from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from studio import bridge, projects, quotas
from studio.service import Conflict, Invalid, Studio


class Creation(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.studio = Studio(self.root / "test.db")
        root = patch.object(projects, "ROOT", self.root)
        root.start()
        self.addCleanup(root.stop)

    def test_reject_paths(self):
        for name in ("", "..", r"a\b", "a:b", "/tmp", "工作.", "aux.txt", "con", "Worktrees",
                     "lpt1", "com².ini", " abc", "-xyz", "a" * 61, None, []):
            with self.subTest(name=name), self.assertRaises(Invalid):
                self.studio.create_project({"name": name})

    @patch.object(bridge, "orca")
    def test_create_and_reject_duplicate(self, cli):
        name = "新项目 01"
        main = self.root / name
        partner = self.root / "Worktrees" / name / "partner"
        cli.return_value = dict(worktrees=[
            dict(hostId="local", path=str(path), repoId="new") for path in (main, partner)
        ])
        self.assertEqual(self.studio.create_project({"name": name}), {"projectId": "new"})
        first, common = bridge.git_info(str(main))
        second, other = bridge.git_info(str(partner))
        self.assertTrue(common.samefile(other))
        self.assertEqual(first["head"], second["head"])
        self.assertEqual((first["branch"], second["branch"]), ("main", "ai/partner"))
        self.assertEqual(first["dirty"] + second["dirty"], 0)
        self.assertFalse(bridge.run(["git", "-C", str(main), "remote"]))
        self.assertIn("ai/partner", (main / "AGENTS.md").read_text(encoding="utf-8"))
        (main / "README.md").write_text("keep", encoding="utf-8")
        with self.assertRaises(Conflict):
            self.studio.create_project({"name": name})
        self.assertEqual((main / "README.md").read_text(encoding="utf-8"), "keep")

    @patch.object(bridge, "orca", side_effect=bridge.Unavailable())
    def test_offline(self, cli):
        with self.assertRaises(Conflict):
            self.studio.create_project({"name": "offline"})
        self.assertFalse((self.root / "offline").exists())


class Quota(unittest.TestCase):
    def test_remaining(self):
        row = quotas.codex_windows(dict(rateLimits=dict(primary=dict(
            usedPercent=15, windowDurationMins=300, resetsAt=1000))))[0]
        self.assertEqual((row["remaining"], row["label"], row["model"]), (85, "5 小时", ""))
        groups = [dict(name="Gemini Models", description="Models: Gemini Neon, Gemini Carbon",
                       buckets=[dict(window="weekly", remaining_fraction=0.103), dict(window="5h")])]
        result = quotas.agy_windows(groups, [dict(label="Gemini Neon", id="neon"), dict(label="Other", id="x")])
        self.assertEqual(result[0]["models"], ["neon"])
        self.assertEqual(result[0]["remaining"], 10.3)
        self.assertIsNone(result[1]["remaining"])

    @patch.object(quotas, "read_agy", side_effect=bridge.Unavailable("private"))
    @patch.object(quotas, "read_codex", return_value=[dict(remaining=0)])
    def test_partial_and_cache(self, first, second):
        q = quotas.Quotas()
        result = q.get()
        self.assertIs(result, q.get())
        self.assertNotIn("private", str(result))
        self.assertTrue(result["providers"]["antigravity"]["error"])
        self.assertEqual(result["providers"]["codex"]["windows"][0]["remaining"], 0)
        q.get(refresh=True)
        self.assertEqual((first.call_count, second.call_count), (2, 2))
