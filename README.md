<div align="center">

<img src="./images/brand.svg" width="300"/>

<br>
<br>

[![CI](https://img.shields.io/github/actions/workflow/status/opanel-mc/opanel/ci.yml)](https://github.com/opanel-mc/opanel/actions/workflows/ci.yml)
[![LICENSE](https://img.shields.io/badge/license-GPL_3.0-blue.svg "LICENSE")](./LICENSE)
[![Discord](https://img.shields.io/discord/1498964171331604572?logo=discord&logoColor=fff&color=5865f2&label=discord)](https://discord.gg/agFxufTMqC)
[![Stars](https://img.shields.io/github/stars/opanel-mc/opanel.svg?label=Stars)](https://github.com/opanel-mc/opanel/stargazers)

> A Minecraft server management panel

English | [中文](README-zh.md)

</div>

## Description

OPanel is a management panel for Minecraft server administrators, and it comes as a server-side plugin that can be run on Paper, Leaves, Folia, Fabric, Forge, NeoForge and even Pumpkin servers. With the web panel, you can manage your server in a more reliable, intuitive and simple way!

### Features

The features of OPanel include:

- Dashboard that provides a comprehensive overview of the server
- Saves manager that helps you easily upload, download, delete or enable your saves through a simple interface.
- Players manager that helps you manage players, banned players and whitelist, and perform actions like kick, ban or changing permissions.
- Gamerules editor that assists you to toggle gamerules without entering any command.
- Plugin manager that allows you to enable / disable plugins or mods and view detailed plugin information.
- Server terminal that can directly send messages or execute commands from the web panel.
- Builtin real-time map viewer.
- Server logs manager and viewer.
- MCP Server: You can use your AI agent (e.g. Claude Code, OpenClaw) to manage your server via [OPanel MCP](https://github.com/opanel-mc/opanel-mcp).
- Open API: You can configure OPanel Open API to show real-time server status and statistics on the official website of your server.

### Supported Languages

Chinese (including Simplified, Traditional, Cantonese), English, Japanese, French, German, Korean

### Social

## Usage

Read the [Quick Start](https://opanel.cn/docs/quick-start) to get started.

## Screenshots

|||
|:---:|:---:|
|![Dashboard](./images/preview-dashboard.png)|![Monitor](./images/preview-monitor.png)|
|**Dashboard**|**Monitor**|
|![Map](./images/preview-map.png)|![Players Manager](./images/preview-players.png)|
|**Map**|**Players Manager**|
|![Inventory Editor](./images/preview-inventory.png)|![Item NBT Editor](./images/preview-inventory-nbt.png)|
|**Inventory Editor**|**Item NBT Editor**|
|![Terminal](./images/preview-terminal.png)|![Scheduled Tasks](./images/preview-tasks.png)|
|**Terminal**|**Scheduled Tasks**|
|![Plugin Manager](./images/preview-plugins.png)||
|**Plugin Manager**||

## Extensions

OPanel extensions can extend OPanel without modifying its core by adding custom backend APIs, panel pages, and event listeners. Read the [Extension Development Guide](https://opanel.cn/docs/extension) to get started.

### Develop with AI Agents

If you want to use an AI agent to quickly develop an OPanel extension, you can install the [Agent Skill](https://agentskills.io/home) provided by OPanel.

```shell
npx skills add opanel-mc/opanel
```

## Contributing

See [Contributing Guidelines](https://opanel.cn/docs/contributing) for more information.

See [Building OPanel](./BUILDING.md) for target-specific Gradle builds, frontend
environment variables, and standalone Pumpkin builds.

## Friend Links

[<img src="./images/friends/rainyun.png" width="300"/>](https://rainyun.com/opanel_)

## Star History

[![Star History](https://api.star-history.com/chart?repos=opanel-mc/opanel&type=date&legend=top-left&sealed_token=WGOOH6Aj_imV2YyQlr8o89vo7neQvl34-NzvZO2xplwkkWLdJM1KCZ79qnoqaXUyXMg-WvSNA70ul2l63dObZdz7Vmp1oXnIe3AJlfjIHe30ioBRtOF0VxdDl61P0clf0I5Ij_YZ4YnYw_MGIIwz4crUiSnfL3c3Rk-3OL1uaMAJ45sfcGNCRolnkqU3)](https://www.star-history.com/?type=date&legend=top-left&repos=opanel-mc%2Fopanel)

## License

[GPL-3.0](./LICENSE)

[Third Party Notices](./ThirdPartyNotices.txt)
