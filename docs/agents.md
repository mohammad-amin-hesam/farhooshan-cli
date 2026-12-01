# AI agents and MCP

Persian: [اتصال ایجنت هوش مصنوعی به فرهوشان](https://www.farhooshan.ir/guide/api/agents).

## An agent that can run commands

```bash
npm i -g farhooshan
farhooshan login
farhooshan skill install            # ~/.claude/skills; --project for this folder, --dir for another place
```

The [skill](../skill/SKILL.md) tells the agent which command to use, in which order, and to show you the price first. Any agent can read it: `farhooshan skill` prints it.

## MCP on your computer

```json
{ "mcpServers": { "farhooshan": { "command": "npx", "args": ["-y", "farhooshan", "mcp"], "env": { "FARHOOSHAN_API_KEY": "fh_..." } } } }
```

`env` is not needed after `farhooshan login`. Tools: `search_operations`, `describe_operation`, `call_operation`, `wait_for`, `upload_files`, `download_file`, `save_operation_file`.

## Remote MCP

`https://api.farhooshan.ir/v1/mcp` (Streamable HTTP) with the header `Authorization: Bearer <key>`:

```bash
claude mcp add --transport http farhooshan https://api.farhooshan.ir/v1/mcp --header "Authorization: Bearer $FARHOOSHAN_API_KEY"
```

Web chats that only accept OAuth connectors are not supported yet.

## n8n, Make and your own code

Use an HTTP request to [`POST /v1/ops/{name}`](api.md) with a key from [API keys](https://www.farhooshan.ir/app/api).

## Keep the key safe

Put it in an environment variable or the tool's secret store. Do not paste it into a chat.
