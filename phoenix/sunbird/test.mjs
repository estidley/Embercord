import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";

const source = readFileSync(new URL("./embercord.js", import.meta.url), "utf8");
assert.doesNotMatch(source, /^\/\/ @permissions/m);

function fixture() {
    const hooks = { choices: [], hidden: new Set(), copied: [], toasts: [] };
    const phoenix = {
        onAccountSwitch(fn) { hooks.switchUser = fn; },
        onUnload(fn) { hooks.unload = fn; },
        settings: { define(schema) {
            hooks.schema = schema;
            hooks.settings = Object.fromEntries(Object.entries(schema).map(([key, value]) => [key, value.default]));
            return hooks.settings;
        } },
        commands: { register(command) { hooks.command = command; } },
        ui: {
            addMessageAction(action) { hooks.action = action; },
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
