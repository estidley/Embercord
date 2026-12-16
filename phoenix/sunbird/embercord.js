// @description Collect rendered messages by ID, show message latency and hide request counts in Phoenix.
// @author Embercord
// @version 0.2.0
// @permissions gateway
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
    let generation = 0;
    /** @type {Map<string, {nonce:string, authorId:string}>} */
    const timing = new Map();
    /** @type {Map<string, Promise<void>>} */
    const pending = new Map();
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
        latency: { type: "switch", title: "Show message latency", default: true, onChange(value) { if (!value) timing.clear(); refresh(); } },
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
        generation++;
        pending.clear();
        watched = account = "";
        entries.clear();
    }
    phoenix.onAccountSwitch(() => {
        timing.clear();
        clear();
        refresh();
    });
    phoenix.onUnload(() => {
        clear();
        timing.clear();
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
            generation++;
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
        const info = timing.get(ctx.messageId);
        const m = ctx.message;
        const author = m?.author?.id ?? info?.authorId;
        if (!settings.latency || m?.author?.bot || (settings.ignoreSelf && author && author === (ctx.currentUserId || account))) return null;
        const nonce = String(m?.nonce ?? info?.nonce);
        if (!/^\d{16,20}$/.test(nonce) || !/^\d{16,20}$/.test(ctx.messageId)) return null;
        // Vencord MessageLatency uses the high 42 bits for the millisecond time.
        let delta = Number((BigInt(ctx.messageId) >> 22n) - (BigInt(nonce) >> 22n));
        if (Math.abs(delta + 1471228928) <= 86400000) delta += 1471228928;
        if (!settings.millis) delta = Math.round(delta / 1000) * 1000;
        if (Math.abs(delta) < Math.max(0, settings.seconds) * 1000 || !delta) return null;
        return (delta < 0 ? "Clock ahead " : "Delay ") + (Math.abs(delta) / 1000).toFixed(settings.millis ? 3 : 0) + "s";
    }

    // Desktop 0.8.4 sends only the message ID to header renderers. Read a
    // single exact key in the explicitly watched channel, never scan history.
    /** @param {Phoenix.MessageContext} ctx */
    async function readWatched(ctx) {
        const channelId = watched;
        const currentUserId = account;
        const token = generation;
        const key = channelId.padStart(20, "0") + ":" + ctx.messageId.padStart(20, "0");
        try {
            const rows = await phoenix.stores.sql("SELECT v FROM messages WHERE k = ?", key);
            if (token !== generation || channelId !== watched || !rows.length) return;
            const message = typeof rows[0].v === "string" ? JSON.parse(rows[0].v) : rows[0].v;
            if (message) collect({ ...ctx, message, channelId, currentUserId });
        } catch {
            if (token !== generation) return;
            watched = "";
            generation++;
            phoenix.ui.toast("Watch stopped. Phoenix could not read the selected chat.");
        }
    }

    /** @param {Phoenix.MessageContext} ctx */
    function label(ctx) {
        const saved = (!ctx.currentUserId || ctx.currentUserId === account) && entries.has(ctx.messageId);
        return [saved ? "Collected" : "", latency(ctx)].filter(Boolean).join(" · ") || null;
    }

    const marker = phoenix.ui.addMessageAccessory({
        placement: "header",
        render(ctx) {
            if (watched && ctx.currentUserId === account && ctx.channelId === watched && ctx.message) collect(ctx);
            if (watched && !ctx.channelId && !ctx.currentUserId && !ctx.message && /^\d{1,20}$/.test(ctx.messageId)) {
                const id = ctx.messageId;
                let job = pending.get(id);
                if (!job && pending.size < 64) {
                    job = readWatched(ctx);
                    pending.set(id, job);
                    job.finally(() => { if (pending.get(id) === job) pending.delete(id); });
                }
                if (job) return job.then(() => label(ctx));
            }
            return label(ctx);
        }
    });

    // Retain only a bounded set of nonce/author pairs for latency, never event bodies.
    phoenix.on(phoenix.gateway.messageCreate, m => {
        if (!settings.latency || !m.author?.id || m.author.bot || !/^\d{16,20}$/.test(String(m.nonce))) return;
        if (timing.size >= 512) timing.delete(timing.keys().next().value ?? "");
        timing.set(m.id, { nonce: String(m.nonce), authorId: m.author.id });
        marker.update?.(m.id);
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
        const user = ctx.currentUserId || account;
        const channel = ctx.channelId;
        if (!user || !channel || !/^\d{1,20}$/.test(channel) || (account && user !== account)) {
            phoenix.ui.toast("Right-click a message and choose Embercord controls first.");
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
            generation++;
            pending.clear();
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

    // Desktop slash commands lack account identity. Anchor the first session
    // in the message menu, which supplies both the account and channel.
    phoenix.ui.addMessageAction({
        label: "Embercord controls",
        onPress(ctx) {
            if (!ctx.currentUserId) { phoenix.ui.toast("Account unavailable. Try another message."); return; }
            void menu(ctx);
        }
    });

    phoenix.commands.register({
        name: "embercord",
        description: "Watch rendered messages, copy the collection or clear it locally",
        execute(_args, ctx) {
            if (!ctx.currentUserId && (!account || (!watched && !Array.from(entries.values()).some(e => e.channel_id === ctx.channelId)))) {
                phoenix.ui.toast("Right-click a message and choose Embercord controls first.");
                return;
            }
            return menu(ctx);
        }
    });
})();
