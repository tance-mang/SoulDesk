import tempfile, unittest
from pathlib import Path
from codex_link import Sessions


class TestLink(unittest.TestCase):
    def test_transitions(self):
        with tempfile.TemporaryDirectory() as d:
            s = Sessions(Path(d))
            file = Path(d) / "2026/01/01/rollout-test.jsonl"
            file.parent.mkdir(parents=True)

            def emit(a):
                with file.open("ab") as f:
                    f.write(
                        b'{"timestamp":"2026-01-01","ordinal":752,"type":"event_msg","payload":{"type":"'
                        + a.encode()
                        + b'"}}\n'
                    )

            emit("task_started")
            self.assertEqual(s.poll(), "busy")
            self.assertEqual(s.poll(), "busy")
            emit("exec_approval_request")
            self.assertEqual(s.poll(), "approval")
            emit("task_complete")
            self.assertEqual(s.poll(), "done")
            self.assertIsNone(s.poll())
            emit("task_started")
            emit("turn_aborted")
            self.assertEqual(s.poll(), "paused")
            emit("task_failed")
            self.assertEqual(s.poll(), "failed")
