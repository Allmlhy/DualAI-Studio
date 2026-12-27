import http.client
import json
from pathlib import Path
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch

from app import studio_running
from studio import bridge
from studio.server import LocalServer
from studio.service import Conflict, Invalid, Studio


def workspace(branch, main):
    return dict(
        id=branch,
        path=f"H:/test/{branch}",
        name=branch,
        main=main,
        sessions=[],
        dirty=0,
        error="",
        branch=branch,
        head="123",
    )


def request(mode="dual"):
    return dict(
        mode=mode,
        projectId="p",
        prompt='检查 "A & B" 和 $env:USERPROFILE\n逐项汇报',
        codex=dict(model="one", effort="high"),
        antigravity=dict(model="gemini-4-neon", effort="xhigh"),
    )


class StudioCase(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.studio = Studio(self.folder / "history.db")
        self.main = workspace("main", True)
        self.worker = workspace("ai/antigravity", False)
        self.project = dict(id="p", name="开发", workspaces=[self.main, self.worker])
        self.sessions = {}
        discovery = patch.object(bridge, "discover", return_value=([self.project], self.sessions, False))
        self.discover = discovery.start()
        self.addCleanup(discovery.stop)
        models = patch.object(
            bridge,
            "catalog",
            side_effect=lambda agent: [
                dict(id=request()[agent]["model"], efforts=[dict(value=request()[agent]["effort"])])
            ],
        )
        self.catalog = models.start()
        self.addCleanup(models.stop)
        cli = patch.object(
            bridge, "orca", return_value={"outcome": {"kind": "structured", "sessionId": "s"}}
        )
        self.orca = cli.start()
        self.addCleanup(cli.stop)
        native = patch.object(bridge, "run", return_value="gemini-4-neon-xhigh\tGemini Neon (XHigh)")
        self.native = native.start()
        self.addCleanup(native.stop)

    def test_reverse_roles(self):
        self.worker["branch"] = "ai/partner"
        task = self.studio.submit(dict(request(), lead="antigravity"))
        self.assertEqual(task["lead"], "antigravity")
        args = self.orca.call_args.args
        self.assertEqual(args[args.index("--agent")+1], "antigravity")
        self.assertEqual(args[args.index("--model")+1], "gemini-4-neon-xhigh")
        self.assertIn("--agent codex --model one --effort high", args[-1])
        self.assertIn("ai/partner", args[-1])
        self.assertEqual(self.studio.history.recent()[0]["lead"], "antigravity")

    def test_solo_anti(self):
        task = self.studio.submit(dict(request("solo"), lead="antigravity", codex=None))
        self.assertFalse(task["codex"]["model"])
        self.assertNotIn("--agent codex", self.orca.call_args.args[-1])

    def test_locked_project_and_invalid_agent(self):
        self.project["fixedLead"] = "codex"
        with self.assertRaises(Conflict):
            self.studio.submit(dict(request(), lead="antigravity"))
        with self.assertRaises(Invalid):
            self.studio.submit(dict(request(), lead="other"))
        self.orca.assert_not_called()

    def test_effort_uses_only_listed_native_ids(self):
        selection = request()["antigravity"]
        self.native.return_value = "gemini-4-neon-high\tGemini Neon (High)"
        self.assertEqual(bridge.worker_flags(selection), "--model gemini-4-neon --effort xhigh")
        self.assertEqual(bridge.worker_flags(dict(model="custom", effort="")), "--model custom")

    def test_cached_catalogs_only_on_regular_refresh(self):
        self.studio.state()
        self.studio.expires = 0
        self.studio.state()
        self.assertEqual(self.discover.call_count, 2)
        self.assertEqual(self.catalog.call_count, 2)
        self.studio.submit(request())
        self.assertEqual(self.catalog.call_count, 4)
        self.assertEqual(self.discover.call_count, 3)

    def test_unavailable_catalog_is_not_cached(self):
        self.studio.state()
        self.catalog.side_effect = bridge.Unavailable("down")
        self.assertFalse(self.studio.state(refresh=True)["models"]["codex"])
        self.studio.expires = 0
        self.studio.state()
        self.assertEqual(self.catalog.call_count, 6)

    def test_dual_launch_and_history(self):
        task = self.studio.submit(request())
        self.assertEqual(task["sessionId"], "s")
        self.assertEqual(task["status"], "starting")
        command = self.orca.call_args.args
        self.assertEqual(command[:2], ("agent", "launch"))
        self.assertEqual(command[command.index("--worktree") + 1], "id:main")
        self.assertEqual(command[command.index("--effort") + 1], "high")
        self.assertIn("--model gemini-4-neon-xhigh", command[-1])
        self.assertTrue(command[-1].endswith(request()["prompt"]))
        self.sessions["main"] = [dict(id="s", state="working")]
        self.assertEqual(self.studio.state()["tasks"][0]["status"], "working")
        self.sessions["main"][0]["state"] = "done"
        self.studio.state(refresh=True)
        other = Studio(self.folder / "history.db")
        self.assertEqual(other.history.recent()[0]["status"], "done")

    def test_solo_ignores_missing_worker(self):
        self.project["workspaces"].pop()
        with self.assertRaises(Conflict):
            self.studio.submit(request())
        self.studio.submit(request("solo"))
        self.assertNotIn("antigravity", self.orca.call_args.args[-1])
        self.orca.assert_called_once()

    def test_delivery_keeps_project_and_per_task_limits(self):
        body = {**request(), "prompt": "只做本地提交，这次不推送"}
        self.studio.submit(body)
        prompt = self.orca.call_args.args[-1]
        self.assertIn("默认仅本地交付", prompt)
        self.assertIn("已明确授权当前项目自动推送并指定目标仓库", prompt)
        self.assertIn("用户本次要求不推送时禁止推送", prompt)
        self.assertTrue(prompt.endswith(body["prompt"]))

    def test_does_not_target_unrelated_branch(self):
        self.worker["branch"] = "release"
        with self.assertRaises(Conflict):
            self.studio.submit(request())
        self.orca.assert_not_called()

    def test_diverged_branch_protected(self):
        self.worker["head"] = "456"
        with patch.object(bridge, "run", side_effect=bridge.Unavailable("diverged")), self.assertRaises(
            Conflict
        ):
            self.studio.submit(request())
        self.orca.assert_not_called()

    def test_confirmed_checkout_changed(self):
        body = request()
        body["targets"] = [{k: w[k] for k in ("id", "branch", "head")} for w in (self.main, self.worker)]
        self.main["branch"] = "other"
        with self.assertRaises(Conflict):
            self.studio.submit(body)
        self.orca.assert_not_called()

    def test_prompt_not_delivered(self):
        self.orca.return_value = dict(prompt=dict(outcome="failed"), outcome=dict(sessionId="s"))
        self.assertEqual(self.studio.submit(request())["status"], "unknown")
        self.sessions["main"] = [dict(id="s", state="done")]
        task = self.studio.state()["tasks"][0]
        self.assertEqual((task["status"], task["sessionId"]), ("unknown", "s"))

    def test_stale_launch_persisted(self):
        task = dict(id="stale", status="starting", sessionId="", createdAt="2020-01-01T00:00:00+00:00")
        self.studio.history.reserve(task)
        self.studio.state()
        self.assertEqual(self.studio.history.recent()[0]["status"], "unknown")

    def test_rejects_bad_request(self):
        for change in [
            dict(prompt=" \t"),
            dict(prompt="a" * 3001),
            dict(mode="other"),
            dict(projectId="x"),
            dict(codex=dict(model="--other")),
            dict(antigravity=dict(model="gemini-4-neon", effort="max")),
        ]:
            with self.subTest(keys=list(change)), self.assertRaises(Invalid):
                self.studio.submit({**request(), **change})
        self.orca.assert_not_called()

    def test_does_not_launch_into_busy_or_dirty_workspace(self):
        for space in [self.main, self.worker]:
            for changes in [
                dict(sessions=[dict(state="waiting")]),
                dict(sessions=[dict(state="working")]),
                dict(dirty=1),
                dict(dirty=None),
                dict(error="Git unavailable"),
            ]:
                with patch.dict(space, changes), self.assertRaises(Conflict):
                    self.studio.submit(request())
        self.orca.assert_not_called()

    def test_offline_keeps_history(self):
        self.studio.submit(request())
        self.discover.side_effect = bridge.Unavailable("offline")
        self.catalog.side_effect = bridge.Unavailable("unavailable")
        state = self.studio.state(refresh=True)
        self.assertFalse(state["online"])
        self.assertEqual(len(state["tasks"]), 1)
        self.assertTrue(state["warnings"])
        with self.assertRaises(Conflict):
            self.studio.submit(request())

    def test_ambiguous_launch_never_retries(self):
        self.orca.side_effect = bridge.Unavailable("timeout")
        result = self.studio.submit(request())
        self.assertEqual(result["status"], "unknown")
        with self.assertRaises(Conflict):
            self.studio.submit(request())
        self.orca.assert_called_once()

    def test_inflight_launch(self):
        with self.studio.launching, self.assertRaises(Conflict):
            self.studio.submit(request())
        self.orca.assert_not_called()

    def test_second_process_respects_reservation(self):
        other = Studio(self.folder / "history.db")

        def launch(*args, **kwargs):
            with self.assertRaises(Conflict):
                other.submit(request())
            return dict(outcome=dict(sessionId="active"))

        self.orca.side_effect = launch
        self.studio.submit(request())
        self.assertEqual(other.history.recent()[0]["sessionId"], "active")
        self.orca.assert_called_once()

    def test_http_boundary(self):
        (self.folder / "index.html").write_text("DualAI Studio")
        server = LocalServer(0, self.studio, self.folder)
        self.addCleanup(server.server_close)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.shutdown)

        def call(path, payload=None, **headers):
            client = http.client.HTTPConnection(server.host, timeout=3)
            self.addCleanup(client.close)
            client.request("POST" if payload is not None else "GET", path, payload, headers)
            response = client.getresponse()
            response.read()
            return response.status

        valid = {"Origin": server.url, "Content-Type": "application/json", "X-Studio": "1"}
        body = json.dumps(request())
        self.assertEqual(call("/"), 200)
        self.assertTrue(studio_running(server.server_port))
        self.discover.assert_not_called()
        self.assertEqual(call("/../index.html"), 404)
        self.assertEqual(call("/history.db"), 404)
        self.assertEqual(call("/", Host="other"), 403)
        self.assertEqual(call("/api/state"), 403)
        self.assertEqual(call("/api/state", **valid), 200)
        self.assertEqual(call("/api/state?refresh=1", **valid), 200)
        self.assertEqual(self.catalog.call_count, 4)
        self.assertEqual(call("/api/tasks", body, **{**valid, "Origin": "https://example.org"}), 403)
        self.assertEqual(call("/api/tasks", "[]", **valid), 400)
        self.assertEqual(call("/api/tasks", "{", **valid), 400)
        self.assertEqual(call("/api/tasks", body, **valid), 201)
        self.orca.assert_called_once()


class BridgeCase(unittest.TestCase):
    def test_cached_registry_reads_new_sessions(self):
        registry = {}
        with patch.object(bridge, "orca", return_value=dict(repos=[], worktrees=[], agents=[])) as mocked:
            bridge.discover(registry)
            mocked.reset_mock()
            mocked.return_value = dict(agents=[dict(agent="codex", worktreeId="w", state="working")])
            _, sessions, _ = bridge.discover(registry)
            mocked.assert_called_once_with("agent", "list")
            self.assertEqual(sessions["w"][0]["state"], "working")

    def test_real_git(self):
        with tempfile.TemporaryDirectory() as root:

            def git(*args):
                subprocess.run(["git", "-C", root, *args], capture_output=True, check=True)

            git("init", "-b", "main")
            self.assertEqual(bridge.git_info(root)[0]["error"], "尚无提交")
            (Path(root) / "old name.txt").write_text("text")
            git("add", "--", "old name.txt")
            git(
                "-c",
                "user.name=Test",
                "-c",
                "user.email=test@example.invalid",
                "-c",
                "commit.gpgsign=false",
                "commit",
                "--allow-empty",
                "-m",
                "初始",
            )
            info, common = bridge.git_info(root)
            self.assertEqual(common, Path(root) / ".git")
            self.assertEqual(info["branch"], "main")
            self.assertEqual(info["dirty"], 0)
            self.assertEqual(info["commits"][0]["subject"], "初始")
            (Path(root) / "新文件.txt").write_text("x")
            self.assertEqual(bridge.git_info(root)[0]["changes"], ["?? 新文件.txt"])
            git("mv", "old name.txt", "new name.txt")
            updated = bridge.git_info(root)[0]
            self.assertEqual(updated["changes"][0], "R  old name.txt -> new name.txt")
            self.assertEqual(updated["dirty"], 2)
            git("switch", "--detach", "HEAD")
            self.assertEqual(bridge.git_info(root)[0]["error"], "分离的 HEAD")

    def test_only_local_git_and_safe_session_fields(self):
        row = dict(id="w", path=".", repoId="repo", hostId="local", displayName="main", isMainWorktree=True)
        replies = {
            "repo": dict(repos=[dict(id="repo", displayName="Demo", kind="git")]),
            "worktree": dict(worktrees=[row, {**row, "hostId": "remote"}]),
            "agent": dict(
                agents=[
                    dict(
                        agent="codex",
                        worktreeId="w",
                        state="working",
                        orcaSessionId="abc",
                        lastAssistantMessage="private",
                    )
                ],
                truncated=True,
            ),
        }
        with patch.object(bridge, "orca", side_effect=lambda group, *args: replies[group]), patch.object(
            bridge, "git_info", return_value=({"branch": "main"}, Path("."))
        ):
            projects, sessions, truncated = bridge.discover()
        self.assertTrue(truncated)
        self.assertEqual(len(projects[0]["workspaces"]), 1)
        self.assertNotIn("private", str(sessions))

    def test_bad_cli_result(self):
        with patch.object(bridge, "run", return_value="invalid"), self.assertRaises(bridge.Unavailable):
            bridge.orca("repo", "list")

    def test_unreadable_git_does_not_mask_other_workspace(self):
        row = dict(id="main", path=".", repoId="r", hostId="local", displayName="main", isMainWorktree=True)
        worker = dict(row, id="worker", path="worker", isMainWorktree=False)
        replies = dict(
            repo=dict(repos=[dict(id="r", displayName="test", kind="git")]),
            worktree=dict(worktrees=[row, worker]),
            agent=dict(agents=[dict(agent="codex")]),
        )
        for broken in [".", "worker"]:

            def info(path):
                if path == broken:
                    raise bridge.Unavailable("Git")
                return dict(branch="main", error=""), Path(".")

            with patch.object(bridge, "orca", side_effect=lambda name, *args: replies[name]), patch.object(
                bridge, "git_info", side_effect=info
            ):
                projects, _, incomplete = bridge.discover()
            self.assertTrue(incomplete)
            for ws in projects[0]["workspaces"]:
                if ws["path"] == broken:
                    self.assertIn("无法读取 Git", ws["error"])
                else:
                    self.assertEqual(ws["error"], "")


if __name__ == "__main__":
    unittest.main()
