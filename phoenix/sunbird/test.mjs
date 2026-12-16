import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";

const source = readFileSync(new URL("./embercord.js", import.meta.url), "utf8");
assert.deepEqual(source.match(/^\/\/ @permissions.*$/gm), ["// @permissions gateway"]);

function fixture() {
    const hooks = { choices: [], hidden: new Set(), copied: [], toasts: [] };
    hooks.cache = new Map();
    hooks.reads = [];
    const phoenix = {
        gateway: { messageCreate: "create" },
        on(signal, fn) {
            if (signal !== "create") throw Error("Unexpected subscription");
            hooks.created = fn;
        },
        stores: {
            async sql(query, key) {
                if (query !== "SELECT v FROM messages WHERE k = ?" || !/^\d{20}:\d{20}$/.test(key)) throw Error("Unbounded read");
                hooks.reads.push(key);
                if (hooks.fail) throw Error("Cache unavailable");
                return hooks.cache.has(key) ? [{ v: JSON.stringify(hooks.cache.get(key)) }] : [];
            }
        },
        onAccountSwitch(fn) { hooks.switchUser = fn; },
        onUnload(fn) { hooks.unload = fn; },
        settings: { define(schema) {
            hooks.schema = schema;
            hooks.settings = Object.fromEntries(Object.entries(schema).map(([key, value]) => [key, value.default]));
            return hooks.settings;
        } },
        commands: { register(command) { hooks.command = command; } },
        ui: {
            addMessageAction(action) { if (action.label === "Embercord controls") hooks.controls = action; else hooks.action = action; },
            addMessageAccessory(accessory) {
                hooks.render = accessory.render;
                return { update(id) { hooks.updated = id; } };
            },
            toast(value) { hooks.toasts.push(value); },
            copy(value) { hooks.copied.push(JSON.parse(value)); },
            hideCount(type) { hooks.hidden.add(type); return () => hooks.hidden.delete(type); },
            async showSheet() { return hooks.choices.shift() ?? -1; }
        }
    };
    return { phoenix, hooks };
}

async function scenarios(h) {
    let count = 0;
    const check = (condition, message) => { if (!condition) throw Error(message); count++; };
    const ctx = { channelId: "1", currentUserId: "2" };
    const base = 1260000000000000000n;
    function row(i = 0) {
        const id = String(base + BigInt(i));
        return { ...ctx, messageId: id, message: {
            id, channel_id: "1", content: "hello", author: { id: "3" },
            timestamp: "2026-12-16T00:00:00Z", nonce: String(base - (2500n << 22n)),
            attachments: [{ id: "4", filename: "file", url: "sensitive" }]
        } };
    }
    async function choose(...choices) {
        h.choices.push(...choices);
        check(await h.command.execute("", ctx) === undefined, "command must never send a message");
    }
    check(h.command.name === "embercord", "command registered");
    check(h.render(row()) === "Delay 3s", "latency");
    h.settings.millis = true;
    check(h.render(row()) === "Delay 2.500s", "milliseconds");
    const bot = row();
    bot.message.author.bot = true;
    check(h.render(bot) === null, "skip bot");
    h.settings.ignoreSelf = true;
    check(h.render({ ...row(), currentUserId: "3" }) === null, "skip self");
    h.settings.latency = false;
    await choose(1);
    check(!h.copied.length, "default off");
    h.action.onPress(row());
    check(h.updated === row().messageId, "redraw selected message");
    await choose(0);
    const edited = row();
    edited.message.content = "edited";
    h.render(edited);
    h.render(row(1));
    h.render({ ...row(2), channelId: "5", message: { ...row(2).message, channel_id: "5" } });
    h.render({ ...row(3), currentUserId: "6" });
    h.render({ ...row(4), message: undefined });
    h.render({ ...row(5), messageId: "mismatch" });
    await choose(1);
    const data = h.copied[0].messages;
    check(data.length === 2 && data[0].content === "edited", "ID updates, channel, account and cache guards");
    check(!JSON.stringify(data).includes("sensitive"), "omit signed links");
    await choose(0);
    h.render(row(6));
    await choose(2, 0);
    await choose(1);
    check(h.copied[1].messages.length === 2, "stop and cancelled clear");
    await choose(2, 1);
    await choose(1);
    check(h.copied.length === 2, "confirmed clear");
    await choose(0);
    for (let i = 0; i < 252; i++) h.render(row(i));
    await choose(1);
    check(h.copied[2].messages.length === 250, "bounded collection");
    h.switchUser();
    const pending = choose(0);
    h.switchUser();
    await pending;
    h.render(row());
    await choose(1);
    check(h.copied.length === 3, "account switch cancels open menu and drops data");
    // Sunbird v0.8.4 desktop uses null account IDs for commands and omits
    // everything but the ID in a message accessory.
    const desktop = { channelId: "1", currentUserId: null };
    const header = { ...desktop, channelId: null, messageId: row().messageId };
    const key = "1".padStart(20, "0") + ":" + header.messageId.padStart(20, "0");
    h.cache.set(key, row().message);
    await h.command.execute("", desktop);
    check(h.toasts.at(-1).includes("Right-click"), "require an account anchor");
    check(await h.render(header) === null && !h.reads.length, "no default reads");
    h.settings.latency = true;
    h.created(row().message);
    check(await h.render(header) === "Delay 2.500s" && !h.reads.length, "ID-only latency without reading content");
    h.settings.latency = false;
    h.choices.push(0);
    await h.controls.onPress(row());
    check(!h.reads.length, "wait for actual render");
    const [first, repeat] = await Promise.all([h.render(header), h.render(header)]);
    check(first === "Collected" && repeat === first && h.reads.length === 1 && h.reads[0] === key, "single scoped read");
    const other = row(1);
    h.cache.set(key.slice(0, 21) + other.messageId.padStart(20, "0"), { ...other.message, channel_id: "5" });
    check(await h.render({ ...header, messageId: other.messageId }) === null, "reject mismatched cached channel");
    check(await h.render({ ...header, messageId: row(2).messageId }) === null, "cache miss");
    h.choices.push(1);
    await h.command.execute("", desktop);
    check(h.copied.at(-1).messages.length === 1 && h.copied.at(-1).messages[0].id === header.messageId, "desktop export");
    const delayed = h.render(header);
    h.switchUser();
    check(await delayed === null, "cancel stale reads");
    h.choices.push(0);
    await h.controls.onPress(row());
    h.fail = true;
    await h.render(header);
    const reads = h.reads.length;
    await h.render(header);
    check(h.reads.length === reads && h.toasts.at(-1).includes("stopped"), "cache failure stops watch");
    h.schema.friends.onChange(true);
    h.schema.requests.onChange(true);
    check(h.hidden.size === 2, "hide both counts");
    h.schema.requests.onChange(false);
    check(h.hidden.size === 1, "restore one count");
    h.unload();
    check(!h.hidden.size, "cleanup on unload");
    return count;
}

const script = `const {phoenix, hooks} = (${fixture})();\n${source}\n(${scenarios})(hooks)`;
console.log("Node assertions passed:", await runInNewContext(script, {}));
if (process.argv[2]) {
    const { getQuickJS } = createRequire(process.argv[2])("quickjs-emscripten");
    const vm = (await getQuickJS()).newContext();
    try {
        const result = vm.unwrapResult(vm.evalCode(script));
        try {
            vm.unwrapResult(vm.runtime.executePendingJobs());
            const state = vm.getPromiseState(result);
            if (state.type === "pending") throw Error("QuickJS test did not finish");
            const value = vm.unwrapResult(state);
            try { console.log("QuickJS assertions passed:", vm.dump(value)); }
            finally { value.dispose(); }
        } finally { result.dispose(); }
    } finally { vm.dispose(); }
}
