"""Optional independent MCP SDK client, run only by tests/mcp_session.rs."""
import asyncio
import json
import os
from pathlib import Path
import sys

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.shared.exceptions import McpError


async def test(exe, mode):
    profile = Path(os.environ["KOS_PROFILE"])
    assert profile.name.startswith("kos-mcp-gui-")
    params = StdioServerParameters(command=str(Path(exe).resolve()), args=["--mcp"],
                                   env={"KOS_PROFILE": str(profile)})
    async with stdio_client(params) as streams, ClientSession(*streams) as client:
        handshake = await client.initialize()
        assert handshake.serverInfo.name == "KarrentaOS"
        await client.send_ping()
        tools = (await client.list_tools()).tools
        assert len(tools) == 18
        seen = set()

        async def call(name, /, fail=False, **args):
            reply = await client.call_tool(name, args)
            value = reply.content[0].text
            assert bool(reply.isError) == fail, (name, value[:160])
            if not fail:
                seen.add(name)
            return value

        if mode == "off":
            await call("status", fail=True)
            print("SDK: disabled OK")
            return

        status = json.loads(await call("status"))
        assert status["write"] == (mode == "write")
        if mode == "read":
            for tool in tools:
                if not tool.annotations.readOnlyHint:
                    args = {k: "test" for k in tool.inputSchema["required"]}
                    msg = await call(tool.name, fail=True, **args)
                    assert "Enable changes" in msg
            print("SDK: 12 write tools denied")
            return

        for name, args in [("bad_tool", {}), ("read_text", {}), ("shape", {"extra": 1})]:
            try:
                await client.call_tool(name, args)
            except McpError as exc:
                assert exc.error.code == -32602
            else:
                raise AssertionError(name)
        assert "kos-files" in await call("packages")
        folder = json.loads(await call("mkdir", parent="home", name="Папка"))["id"]
        await call("move", fail=True, id=folder, parent=folder, name="cycle")
        text = "Привет\nМир 🐸"
        file = json.loads(await call("new_file", parent=folder, name="qa.txt", text=text))["id"]
        assert await call("read_text", id=file) == text
        big = "Ф" * 524288
        await call("write_text", id=file, text=big)
        assert await call("read_text", id=file) == big
        await call("write_text", fail=True, id=file, text=big+"a")
        await call("write_text", id=file, text=text)
        await call("move", id=file, parent="home", name="qa.txt")
        assert any(f["id"] == file and f["parent"] == "home"
                   for f in json.loads(await call("files")))
        await call("trash", id=file)
        await call("read_text", fail=True, id=file)
        await call("restore", id=file)
        assert await call("read_text", id=file) == text
        note = json.loads(await call("save_note", id="new", title="QA", body=text))["id"]
        await call("save_note", id=note, title="QA", body="changed")
        assert any(n["id"] == note and n["body"] == "changed"
                   for n in json.loads(await call("notes")))
        task = json.loads(await call("save_task", id="new", text=text, done="false"))["id"]
        await call("save_task", id=task, text=text, done="true")
        assert any(t["id"] == task and t["done"] for t in json.loads(await call("tasks")))
        await call("shortcut", fail=True, app="notes", x="NaN", y="0.7")
        await call("shortcut", app="notes", x="0.25", y="0.5")
        await call("shape")
        await call("open", app="notes")
        after = json.loads(await call("status"))
        assert after["settings"]["canvas"]["icons"]["notes"] == [0.25, 0.5]
        assert len(after["settings"]["canvas"]["shapes"]) == len(status["settings"]["canvas"]["shapes"])+1
        window = next(w["id"] for w in after["windows"] if w["app"] == "notes")
        await call("krsh", command=f"snap {window} left")
        assert any(w["id"] == window and w["layout"] == "Left"
                   for w in json.loads(await call("status"))["windows"])
        await call("krsh", command=f"close {window}")
        for command in ["close 999", "theme nonsense", "trash empty", "calc 1/0", "ls\nps"]:
            await call("krsh", fail=True, command=command)
        assert await call("krsh", command="calc 7*6") == "42"
        await asyncio.gather(*(call("status") for _ in range(5)))
        assert seen == {t.name for t in tools}
        print(f"SDK: {handshake.protocolVersion}, {len(seen)} tools OK")


if __name__ == "__main__":
    asyncio.run(test(*sys.argv[1:]))
