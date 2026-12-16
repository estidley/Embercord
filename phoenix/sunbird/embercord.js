// @description Collect rendered messages by ID, show message latency and hide request counts in Phoenix.
// @author Embercord
// @version 0.1.0
// @min-sunbird 0.8.4
// @platform windows
// @enabled false
// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check

(() => {
    /** @typedef {{id:string, channel_id:string, author_id:string, timestamp:string, edited_timestamp:string|null, content:string, attachments:{id:string, filename:string}[]}} Entry */
    /** @type {Map<string, Entry>} */
    const entries = new Map();
    const maxEntries = 250;
    let account = "";
    let watched = "";
    let revision = 0;
    /** @type {Partial<Record<"friendRequests"|"messageRequests", Phoenix.Remover>>} */
    const hidden = {};

    /** @param {"friendRequests"|"messageRequests"} kind @param {boolean} enabled */
    function hide(kind, enabled) {
        hidden[kind]?.();
        delete hidden[kind];
        if (enabled && phoenix.ui.hideCount) hidden[kind] = phoenix.ui.hideCount(kind);
    }

    const settings = phoenix.settings.define({
        collector: { type: "notice", title: "MessageCollector", description: "Use the message menu or /embercord. Up to 250 messages stay in memory until cleared, switched accounts or unloaded." },
        latency: { type: "switch", title: "Show message latency", default: true, onChange: refresh },
        seconds: { type: "number", title: "Latency threshold in seconds", default: 2, onChange: refresh },
        ignoreSelf: { type: "switch", title: "Skip my own latency", default: false, onChange: refresh },
        millis: { type: "switch", title: "Show milliseconds", default: false, onChange: refresh },
        friends: { type: "switch", title: "Hide friend request count", default: false, onChange: value => hide("friendRequests", value) },
        requests: { type: "switch", title: "Hide message request count", default: false, onChange: value => hide("messageRequests", value) }
    });
    hide("friendRequests", settings.friends);
    hide("messageRequests", settings.requests);

    function clear() {
        revision++;
        watched = account = "";
        entries.clear();
    }
    phoenix.onAccountSwitch(clear);
    phoenix.onUnload(() => {
        clear();
        hide("friendRequests", false);
        hide("messageRequests", false);
    });

    /** @param {Phoenix.MessageContext} ctx */
    function collect(ctx) {
        const m = ctx.message;
        if (!m || !ctx.currentUserId || !ctx.channelId || m.id !== ctx.messageId ||
            m.channel_id !== ctx.channelId || !m.author?.id || typeof m.content !== "string" ||
            (account && account !== ctx.currentUserId)) return false;
        if (entries.size >= maxEntries && !entries.has(m.id)) {
            watched = "";
            phoenix.ui.toast("Embercord is full. Copy and clear the collection to continue.");
            return false;
        }
        account = ctx.currentUserId;
        entries.set(m.id, {
            id: m.id, channel_id: m.channel_id, author_id: m.author.id,
            timestamp: m.timestamp, edited_timestamp: m.edited_timestamp ?? null, content: m.content,
            attachments: (m.attachments ?? []).map(a => ({ id: a.id, filename: a.filename }))
        });
        return true;
    }

    /** @param {Phoenix.MessageContext} ctx */
    function latency(ctx) {
        const m = ctx.message;
        if (!settings.latency || !m || m.author?.bot || (settings.ignoreSelf && m.author?.id === ctx.currentUserId)) return null;
        const nonce = String(m.nonce);
        if (!/^\d{16,20}$/.test(nonce) || !/^\d{16,20}$/.test(m.id)) return null;
        // Vencord MessageLatency uses the high 42 bits for the millisecond time.
        let delta = Number((BigInt(m.id) >> 22n) - (BigInt(nonce) >> 22n));
        if (Math.abs(delta + 1471228928) <= 86400000) delta += 1471228928;
        if (!settings.millis) delta = Math.round(delta / 1000) * 1000;
        if (Math.abs(delta) < Math.max(0, settings.seconds) * 1000 || !delta) return null;
        return (delta < 0 ? "Clock ahead " : "Delay ") + (Math.abs(delta) / 1000).toFixed(settings.millis ? 3 : 0) + "s";
    }

    const marker = phoenix.ui.addMessageAccessory({
        placement: "header",
        render(ctx) {
            if (watched && ctx.currentUserId === account && ctx.channelId === watched) collect(ctx);
            const saved = account === ctx.currentUserId && entries.has(ctx.messageId);
            return [saved ? "Collected" : "", latency(ctx)].filter(Boolean).join(" · ") || null;
        }
    });
    function refresh() { marker.update?.(); }

    phoenix.ui.addMessageAction({
        label: "Collect with Embercord",
        visible: ctx => !!ctx.message && !!ctx.currentUserId,
        onPress(ctx) {
            if (collect(ctx)) {
                marker.update?.(ctx.messageId);
                phoenix.ui.toast("Collected messages: " + entries.size);
            } else phoenix.ui.toast("Cannot collect this message.");
        }
    });

    /** @param {Phoenix.UiContext} ctx */
    async function menu(ctx) {
        const user = ctx.currentUserId;
        const channel = ctx.channelId;
        if (!user || !channel || (account && user !== account)) {
            phoenix.ui.toast("Open a chat in your current account first.");
            return;
        }
        const token = ++revision;
        const choice = await phoenix.ui.showSheet({
            title: "Embercord · " + entries.size + "/" + maxEntries,
            text: watched ? "Watching channel " + watched + " until stopped. Only rows rendered there are collected."
                : "Watch collects messages rendered in this channel, including older rows you scroll to. Only archive chats you have permission to save.",
            options: [watched ? "Stop watching" : "Watch this channel", "Copy collection as JSON", "Clear and stop"]
        });
        if (token !== revision) return;
        if (choice === 0) {
            if (watched) watched = "";
            else {
                if (entries.size >= maxEntries) { phoenix.ui.toast("Clear the collection first."); return; }
                account = user;
                watched = channel;
            }
            refresh();
            phoenix.ui.toast(watched ? "Watching this channel" : "Watch stopped");
        } else if (choice === 1) {
            if (!entries.size) { phoenix.ui.toast("No messages collected."); return; }
            phoenix.ui.copy(JSON.stringify({ version: 1, messages: Array.from(entries.values()) }));
            phoenix.ui.toast("Copied " + entries.size + " messages to the clipboard.");
        } else if (choice === 2) {
            if (await phoenix.ui.showSheet({ title: "Clear collection?", text: "Uncopied messages will be lost.", options: ["Cancel", "Clear and stop"] }) !== 1 || token !== revision) return;
            clear();
            refresh();
            phoenix.ui.toast("Collection cleared");
        }
    }

    phoenix.commands.register({
        name: "embercord",
        description: "Watch rendered messages, copy the collection or clear it locally",
        execute(_args, ctx) { return menu(ctx); }
    });
})();
