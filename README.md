# Embercord for Phoenix

This Vencord fork has two experimental implementations for Discord Phoenix on Windows. The original Electron build is separate.

## Inside Phoenix with Sunbird

[embercord.js](phoenix/sunbird/embercord.js) targets the [Sunbird 0.8.4 plugin API](https://github.com/sunbird-tools/sunbird/blob/v0.8.4/crates/runtime/phoenix.d.ts). The plugin has been type-checked and tested with simulated events in Node and QuickJS. Live compatibility with Sunbird and Phoenix is unverified. Sunbird is a third-party runtime with access to the Discord process. The plugin starts disabled. Version 0.2.0 requests the Sunbird `gateway` grant, which permits observing gateway events and reading the local message cache. Review this broader access before enabling it. Sunbird requires a fresh install when permissions increase.

If you already use Sunbird, open **Settings → Sunbird → Plugins → + File**, select the JavaScript file and enable it. Review the code before enabling. The plugin does not require the Windows toolbar.

- **MessageCollector** adds **Collect with Embercord** to the message menu. Right-click a message and select **Embercord controls** to start a watch. The first action must come from a message menu because desktop slash commands lack account identity. Once a session is active, `/embercord` opens the local panel to stop, copy or clear. Watch collects rows Phoenix renders for the selected channel, including older rows when scrolling. Each header ID triggers an exact lookup in the watched channel's cache. Missing rows and bursts above 64 concurrent lookups can be skipped. Stop explicitly in the panel. Switching channels alone does not end a watch.
- The session holds up to 250 messages in memory. A repeat rendering of a watched message updates its entry by ID. The collection can span multiple channels through manual selection. Switching accounts, unloading or clearing discards the data. **Copy collection as JSON** puts message text, IDs, timestamps and attachment names on the system clipboard. Clipboard history and sync may retain copies. Only archive chats you have permission to save.
- **MessageLatency** shows approximate delay or clock skew in message headers when the client supplies a usable nonce. While enabled, this keeps up to 512 message IDs, author IDs and nonces from incoming events in memory for timing. Self filtering requires a known account from the message menu.
- **NoPendingCount** can hide friend and message request badges on builds that support these controls. Both switches start off.

This implementation does not fetch history from Discord, record voice or presence, or sync to a connector. A collected entry remains in memory if the original is deleted. The command does not send a chat message. The plugin does not use network APIs or persistent storage for messages.

### Test the plugin

Run `node phoenix/sunbird/test.mjs` from the checkout for simulated UI and account events. To run the same checks in QuickJS, pass the absolute path of a package.json where `quickjs-emscripten@0.31.0` is installed as the first argument. The test imports only this optional dependency and uses synthetic messages.

## Windows toolbar

The Windows toolbar runs separately, follows the Phoenix window and uses Windows accessibility labels. It needs no Sunbird installation.

Open a conversation in the English Windows Phoenix client. From the checkout, run the following in PowerShell with .NET Framework 4.8 installed.

```powershell
.\phoenix\build.ps1
.\phoenix\bin\Embercord.exe --test | Out-String
.\phoenix\bin\Embercord.exe --probe | Out-String
.\phoenix\bin\Embercord.exe
```

The test uses synthetic data for snapshot export, watch mode, timestamps and character-count thresholds. The probe checks the active message list twice without saving any messages. Both return exit code zero on success.

## Use the toolbar

Bring Phoenix to the foreground. The toolbar follows the main window. Restart Embercord if you restart Phoenix.

- **Save chat** saves the visible rows once to a JSON file.
- **Watch chat** asks for confirmation before sampling the open conversation every two seconds. Click **Stop** to finish. Leaving Phoenix, losing the message list or detecting a change in the chat label, list identity or window title ends the session. Watch starts off each time. Each session writes a separate JSON Lines file with batches of newly observed labels.
- **Tools** offers a local-time picker with nine Discord timestamp formats. Copy the result and paste it into the composer. The picker rejects ambiguous and nonexistent times during clock changes.
- **Tools → Count draft** shows the character count on the Tools button. Choose a limit of 2,000 or 4,000. The counter reads the visible composer locally while active and discards the text. Click the count to turn it off. It starts disabled.
- **Files** opens the save directory. **X** closes Embercord.

Watch compares exact accessibility labels and the maximum number of identical rows seen together. Identical messages can merge, changes to labels can appear as new messages, and fast activity between samples can be missed. Conversation detection uses UI labels and runtime IDs, which are not stable Discord IDs. Stop before navigating to another chat.

Snapshots contain the conversation label, UTC capture time and the accessibility label of each visible message row, including partially visible rows. These labels may include author names, timestamps and other metadata. The files are plaintext under phoenix/bin/private. Keep them private and save only conversations you have permission to archive. The tool makes no network requests.

Windows UI Automation exposes rendered labels, which can be incomplete. The tool cannot retrieve offscreen history, stable IDs, attachments, deleted messages, or background events. It does not implement the original MessageCollector connector, themes or Vencord plugin runtime. Tested against Phoenix 2.0.101652. UI changes or localization can break detection.

---


# Vencord

![](https://img.shields.io/github/package-json/v/Vendicated/Vencord?style=for-the-badge&logo=github&logoColor=d3869b&label=&color=1d2021&labelColor=282828)
[![Codeberg Mirror](https://img.shields.io/static/v1?style=for-the-badge&label=Codeberg%20Mirror&message=codeberg.org/Vee/cord&color=2185D0&logo=data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAABmJLR0QA/wD/AP+gvaeTAAAKbUlEQVR4nNVae3AV5RX/nW/3Pva+b24e5HHzIICQKGoiYiW8NFBFgohaa6ctglpbFSujSGurzUinohWsOij/gGX6R2fqOK0d1FYTEZXaTrWCBbEikJCEyCvkeXNvkrunf+zdkJDkPnex/c3cmd29+53v/M6e73znnF2Cydj4Tntldzi6qrN/qKqzf2jy6b7BnL4B1dI7oMp9AyoRAIdVsNMqhlxWMZjtspzyK/Jhr036OMsm//bh2vzPzNSPzBD6xFutd7R0Dq758ky4orkjYuc05RCAkixbeEq2/UCJ1/LczxcX/c5IPfU5DMHmxpbCpu7o1k/b+xc1n43YjJI7EqV+W2RmvuPt0oDjB2vn5bQbITNjAzzdeKK8qTO0bU9T77zucNQUjzofHrvENWWu3aUBZfW6+ZOOZiIrbYXrmUXo9daX3v6i667O/iGRiRLpwqtIvKDc+0efJ3hb/UIaSkdGWgZ4sqGt9r2m3lc/P9HvSWe80ZiRp3TPL/UsX1+bvyvVsSkb4NE3WjbuPNj5SM8Fcvdk4bAKrqvwv7DxhuCPUxmXNIn6XSy3nWr6R8OhrqrU1btwqJ3m/bgwu/SqZJdEUgbYsuuka09b9/4Pm3tLMlPvwuAbpe6m+RcplfdcURBKdG9CA2zZddLV2Nx1+JO2vlxj1LswqCpynlxc6SxLZIS40bueWfy9vXvv/xt5APhXa1/u7v+EPqvfxXK8++IaoO2Vpn9+cLS33FjVLhw+bOotOX7q6N/i3TOhAX7y+rHN/+sBLxm8fah71k93tjw/0f/jGuDJxtZrdh7setA8tS4sdn7eef+v3mmfP95/Ywxw6x9Yev9I35/6Iubv83WVfl5a6Uu3VkoavZEo7TnS/Vo98xi+Yy6UKC3bDp7sd5ut1OWFDjyzNMib6oq5Oug0ezp8dqLfG3r92Nbzr48ywNONJ8obDnV/z2xlAk4ZW1aUqhaJIAvCb5YVqwFn3GBtCBoO9dz5TOPxUbnMKAM0dYa2d5lc2AgCNi8r5klui3aBgWynjE11QZbI3FV3NjQkjnYNbB+lj36wubGlcE9T71xTNQDw0Px8nlvmHl73GmfCrKCL19Tkmh4P9jT1LHz2vVP5+vmwAZq71a1m1/PXTPXwD68eS5KIEVUZd1yZwwumeEw1Qld/lJrPhF7Sz4cNsO+rUK2ZExd6rfj10iCPZ2GJCCoAZuCJxQUc9FvNVAX72kPX6ccC0Hp4zR0Ru1kT2mTCSzeXqn5l/EAniMAqoDLDYZWwqa5EVSzmhaKmsxHbLxvbbgdiBmjpHFxj2mwANlxXxBdPUib8nwgQgqAyEFUZxT4L1i/MN3UpHDsTWQvEDHDoTLjCrIluuyzAt8zMSkhGFhp5hrYUFk3z8IqZftOMcKRj4GIAEM80tFccM8n9Z+Qq+MXigqRIWCQCMzQvYIbKwH1X53FFnjkr88iZsLKpoXWa6BiIrjbDzF67hK23lKp2Obm1LAstPEZVjTwDkAio/2ZQ9dolw/VjAB0DfKfoCg9WGy2cADy1NMhBX2rR3CIRGICq8rAhAg4Jj9UWsDBhg+4MR6vF2VC0zGjB99fk8eJp3pQdyyrRMHF9KURVxswCB6+alWO4o3b2RyeLU32D2UYKnVPm5gfm5qWlrF0Wo4hzbCmoDNw0089XlboNNcLpvsFc0RtRDXuNle+x4Lkbi9PO6WWJIBFGEY+qjGjswtq5eVzosRilLnoiUavoH1INiTCyIDy/vETNcmRW1dl0L4gRVxmx3YFhlwnrry1QrZIxASE0yJIIDaiGSHt8UQFXF2Ve1zusYgzxkXGhyGvFvePUE+mgfyAqhGqAqKWVPv5udbYhSjmtkpYWq6OJqzFjqCpjTpmbl1Rk3klSGRBWmTISNC3Hjo1LgoYFJ0GA1aIVR+cTVxlQoS2Pb18a4PLszMKXzSJYuCySmq4Al03CiytKVYfBhYvLKk1IXE+XLRLhwZp81WlNf26HTFHhd0jhdAYTgKduCPLkgPHfQjitYkLiAIEZBDBlu2R6aF7euCV2Mgg45bDw2qWOdAavnp3D109PPdlJBvpTnYg4kVY3MDMuylVw62WJi63x4LHLZ0TAIR9OdWBVodPUclUQwWmT4hLXfgCIUDfDi6oiR8rzBJzyl8LnkD9KZVCOU8aLN5eoshnJ+Qh4bFJC4gztmEjgrtk5anaKnWWfXfpIuBTLjmSpSILw/E0laq7LuGxsIngVCYmIa96hLRG3TaZ1C/KTfjAEQLFIO8TPFk7aH/RZI8kMWrdgEs8udqXLKSUoMkEW4ETEQTRsoHyPlVZfmVw+Uuy3hR9bVHBQAMD0XPu/Ew24dqqH777K/La1DiKCxyYlRRzQymgG4+oyDxZOTdxZnp5r3wvEWmJ5btuL8W4uzbJh87LitLebdOFVpKSJx4IlwIzbL81CcYLO8iSX/IImGQCYae6Wg/2tXQNjNnW7LPDKyilqZd7ETU2zEBlifNTSS4i9PNFIx44x4jh2nZlBsUr0dN8QP/6XVhEaHJvnlfhtkXd/NF0BUextKRFXFznfGk+JDdcX8tdBHtDa6YpFsB4I9ac88omf8wbEgqa2XAIOme6bM35foqrQ+QZIKwGG80ifVbrXZZNGDfhOVYBvviS9JMMoaP3AEcQpPnHdOxiMGXkKbrx4dGfZY5c4T8H9+vmwAeqXFLXOKXW9r59fWuDA44sKv1byAOBzyCkTH+kdS2f4MLPgXJI0p9T17vrFxcf181GVxEUB+0qfIqt+RcKWFSWGNR4ygd4RTpW4HiCJgFWzstmnSPA7ZLU827pypPwxDB/687GXl1X6Vs6bbGz/LRN80hZCT+yLFZ0cgHED4egACeiXm89GsP9EePuzy4rvGil7jAGYmQDsBjDHUBYZ4GhHBMfORigd4rpnyIS9u6d4rqgnGrUtjCmmSYuOqwB0GcwjbWh9xviurpNnxnDA1IspMPe6bOL755MHJvhKjIgOA7jbJD4pw22Thj+kSIW47h2KRaydVezeP57sCdspRPQqgGeNJJIuBAE+ReJUiOv32mXaXjPZs21C2QnmXgdghyEsMoRfkVMiDgCywF/by9z3xJMb1wCxeHAPgDczZpAh/Iq+HSYmDjCsstgThmf5t4ii8eQm7CgS0SCA5QBezoRApnBaBSyCEhIHCLJEb4ZUd+2SqZSwzE+qpUpEQ9CC4qb01M8cRIQsh8zxiKsMtsn08nvlnrpkyAPj5AGJwMw3AtgGwJ/q2ExxvHsQB74KxfKBMblAyGmTHq4pc4/5GjQeUm6qE9FrAK4E8H6ie41GlkN/jTk6F5Ak2ueUpNmpkgfSMAAAENERAAsB3AHgZDoy0oFdFnBYpXPEBfU4beLRD6Z4qmumug+kIzPjaoeZfQDWAHgAQFam8hLh4MkwWjsHemyS2OF08IYrCjynzZ4zKTCzi5nXMvOnzBw16bevIxR95JOj7DNKb1PqXWa+HMDtAGoBXII0lxq0N2OfAmgA8Hsi2muMhudgesHPzNkA5gKoADADwFRoS8UHQO+x9wLoBNAB4AsAnwM4AOADIjLVxf8L9kdXUOE0IskAAAAASUVORK5CYII=)](https://codeberg.org/Vee/cord)

The cutest Discord client mod

![](https://github.com/user-attachments/assets/3fac98c0-c411-4d2a-97a3-13b7da8687a2)

## Features

-   Easy to install
-   [100+ built in plugins](https://vencord.dev/plugins)
-   Fairly lightweight despite the many inbuilt plugins
-   Excellent Browser Support: Run Vencord in your Browser via extension or UserScript
-   Works on any Discord branch: Stable, Canary or PTB all work
-   Custom CSS and Themes: Inbuilt css editor with support to import any css files (including BetterDiscord themes)
-   Privacy friendly: blocks Discord analytics & crash reporting out of the box and has no telemetry
-   Maintained very actively, broken plugins are usually fixed within 12 hours
-   Settings sync: Keep your plugins and their settings synchronised between devices / apps (optional)


## Installing / Uninstalling

Visit https://vencord.dev/download

## Join our Support/Community Server

https://discord.gg/D9uwnFnqmd

## Sponsors

|     **Thanks a lot to all Vencord [sponsors](https://github.com/sponsors/Vendicated)!!**     |
| :------------------------------------------------------------------------------------------: |
|   [![](https://meow.vendicated.dev/sponsors.png)](https://github.com/sponsors/Vendicated)    |
| *generated using [github-sponsor-graph](https://github.com/Vendicated/github-sponsor-graph)* |


## Star History

<a href="https://star-history.com/#Vendicated/Vencord&Timeline">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Vendicated/Vencord&type=Timeline&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Vendicated/Vencord&type=Timeline" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Vendicated/Vencord&type=Timeline" />
  </picture>
</a>

## Disclaimer

Discord is trademark of Discord Inc. and solely mentioned for the sake of descriptivity.
Mention of it does not imply any affiliation with or endorsement by Discord Inc.

<details>
<summary>Using Vencord violates Discord's terms of service</summary>

Client modifications are against Discord’s Terms of Service.

However, Discord is pretty indifferent about them and there are no known cases of users getting banned for using client mods! So you should generally be fine as long as you don’t use any plugins that implement abusive behaviour. But no worries, all inbuilt plugins are safe to use!

Regardless, if your account is very important to you and it getting disabled would be a disaster for you, you should probably not use any client mods (not exclusive to Vencord), just to be safe

Additionally, make sure not to post screenshots with Vencord in a server where you might get banned for it

</details>
