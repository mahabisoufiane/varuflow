/* Uses the finished site the way visitors do. BASE is where it runs: BASE=http://localhost:3000 node test/site.spec.mjs */
import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";

const base = process.env.BASE ?? "http://localhost:3000";
const MODULES = ["inventory", "invoicing", "finance", "pos", "ai", "analytics"], SOLUTIONS = ["wholesale", "retail", "restaurants"];
const PATHS = ["", "/pricing", "/demo", "/legal/terms", "/legal/privacy", "/legal/cookies", ...MODULES.map((m) => "/modules/" + m), ...SOLUTIONS.map((s) => "/solutions/" + s)];

const name = process.env.BROWSER ?? "chromium";

(async () => {
  const browser = await { chromium, firefox, webkit }[name].launch(), errors = [];
  const visit = async (options = {}) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options })).newPage();
    page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
    page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()} ${m.text()}`));
    return page;
  };
  // Every page, both languages, four widths: it opens, has one h1, nothing sticks out, every picture exists,
  // there is a way to log in, everything that can be pressed is at least 44 px, and no heading breaks a word in two.
  const sizes = new Map();
  for (const [width, height] of [[1440, 900], [820, 1180], [390, 844], [320, 640]]) {
    const page = await visit({ viewport: { width, height } });
    for (const l of ["sv", "en"]) for (const p of PATHS) {
      const res = await page.goto(`${base}/${l}${p}`); assert.equal(res.status(), 200, l + p);
      const s = await page.evaluate(async () => {
        // Copies, so that the page itself is not changed: pictures further down load late.
        const addresses = [...new Set([...document.images].map((i) => i.currentSrc || i.src))], missing = [];
        await Promise.all(addresses.map((src) => { const i = new Image(); i.src = src; return i.decode().catch(() => missing.push(src)); }));
        const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && getComputedStyle(e).visibility === "visible" && !e.matches(".skip"); };
        const small = [...document.querySelectorAll("a, button, summary, input, select, textarea")].filter(seen)
          .filter((e) => { const r = e.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; })
          .map((e) => `${e.textContent.trim() || e.name} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
        const broken_words = [];
        for (const h of document.querySelectorAll("h1, h2, h3")) {
          const walk = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
          for (let n; (n = walk.nextNode()); ) for (const m of n.data.matchAll(/[^\s-]+/g)) {
            const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
            if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) broken_words.push(m[0]);
          }
        }
        const sideways = [...document.querySelectorAll(".scroll")].filter((e) => e.scrollWidth > e.clientWidth && innerWidth < 641).length;
        return { sideways, small, broken_words, login: [...document.querySelectorAll('header a[href$="/auth/login"]')].filter(seen).length, menuLogin: document.querySelectorAll('dialog.menu a[href$="/auth/login"]').length, title1: parseFloat(getComputedStyle(document.querySelector("h1")).fontSize), h1: document.querySelectorAll("h1").length, wide: document.documentElement.scrollWidth - innerWidth, broken: missing, lang: document.documentElement.lang, title: document.title };
      });
      assert.deepEqual([s.h1, s.broken, s.lang], [1, [], l], l + p); assert(s.wide <= 0, `${l}${p} sticks out ${s.wide}px at ${width}`); assert(s.title.length > 3);
      // On a narrow phone the bar has room for the language or for "Log in", and "Log in" is then in the menu.
      assert.equal(s.login, width < 480 ? 0 : 1, `${l}${p} log in, in the bar at ${width}`); assert.equal(s.menuLogin, 1, `${l}${p} has no way to log in at ${width}`); assert.deepEqual([s.small, s.broken_words, s.sideways], [[], [], 0], `${l}${p} at ${width}`);
      // The headline is the same size in both languages.
      const key = width + p; if (l === "sv") sizes.set(key, s.title1); else assert.equal(s.title1, sizes.get(key), `headline size differs between languages on ${p} at ${width}`);
    }
    await page.context().close();
  }
  console.log("pages: passed");

  // The delivery note becomes an invoice and is marked paid, by keyboard, with the right sums, in both languages.
  const WANT = {
    sv: { note: "Följesedel 1042", invoice: "Faktura 1042", buttons: ["Gör ordern till faktura", "Markera som betald", "Börja om"], sums: ["2 450,00", "93,60", "222,50", "2 766,10 kr"], rows: ["1 560,00", "890,00"] },
    en: { note: "Delivery note 1042", invoice: "Invoice 1042", buttons: ["Turn the order into an invoice", "Mark as paid", "Start over"], sums: ["2,450.00", "93.60", "222.50", "SEK 2,766.10"], rows: ["1,560.00", "890.00"] },
  };
  const plainSpaces = (text) => text.replace(/[\u00a0\u202f]/g, " ");
  for (const [width, height] of [[1440, 900], [390, 844], [320, 640]]) for (const l of ["sv", "en"]) {
    const page = await visit({ viewport: { width, height } }), want = WANT[l]; await page.goto(`${base}/${l}`); await page.waitForLoadState("networkidle");
    const sheet = page.locator(".paper[data-step]"), step = page.locator(".invoice .step");
    const read = async (selector) => plainSpaces((await page.locator(selector).allInnerTexts()).join("|"));
    const box = () => page.evaluate(() => [document.querySelector(".paper[data-step]").offsetHeight, document.querySelector(".paper[data-step]").offsetTop]);
    const first = await box();
    assert.equal(await read(".paper-head h2"), want.note); assert(!(await page.locator(".sums").isVisible())); assert.equal(await step.innerText(), want.buttons[0]);
    await step.focus(); await page.keyboard.press("Enter");
    assert.equal(await sheet.getAttribute("data-step"), "1"); assert.equal(await read(".paper-head h2"), want.invoice); assert.deepEqual(await box(), first, "the sheet or the button moved");
    assert.deepEqual((await page.locator(".sums > div:not(.ocr) dd").allInnerTexts()).map(plainSpaces), want.sums);
    assert.deepEqual((await page.locator(".paper tbody td:last-child").allInnerTexts()).map(plainSpaces), want.rows);
    assert.match(await read(".sums .ocr"), /10421/); assert.match(await read(".paper-dates"), /2026-12-31/); assert.match(await read(".paper .seller"), /SE000000000001/);
    assert.match(await read('.invoice [role="status"]'), /2.766[,.]10/);
    await page.keyboard.press("Space");
    assert.equal(await sheet.getAttribute("data-step"), "2"); assert.deepEqual(await box(), first); assert.equal(await step.innerText(), want.buttons[2]);
    // The stamp is shown, stays on the paper and covers no figure.
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".paper-stamp span")).opacity > 0.8); await page.waitForTimeout(250);
    const stamp = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect(), a = r(".paper-stamp span"), paper = r(".paper[data-step]");
      const hits = [...document.querySelectorAll(".paper td, .paper dd, .paper dt")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }).map((e) => e.textContent);
      return { hits, inside: a.left >= paper.left && a.right <= paper.right, wide: document.documentElement.scrollWidth - innerWidth };
    });
    assert.deepEqual(stamp, { hits: [], inside: true, wide: 0 }, `${l} at ${width}`);
    // After each press the stamp and the sum to pay are on screen, and so is the button.
    await page.waitForFunction(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return [".paper-stamp span", ".sums .due", ".invoice .step"].every((s) => r(s).top >= 70 && r(s).bottom <= innerHeight + 1); }, null, { timeout: 5000 });
    // The sum and its label each stay on one line.
    assert(await page.evaluate(() => [...document.querySelectorAll(".sums .due :is(dt, dd)")].every((e) => e.offsetHeight < parseFloat(getComputedStyle(e).fontSize) * 1.6)), "the sum to pay wraps");
    await page.keyboard.press("Enter"); assert.equal(await sheet.getAttribute("data-step"), "0"); assert.equal(await page.evaluate(() => document.activeElement.className.includes("step")), true);
    await page.context().close();
  }
  console.log("delivery note, invoice, paid: passed");

  // On a phone each price starts when it is reached, the note is signed by people, and nothing lies over it.
  {
    const page = await visit({ viewport: { width: 393, height: 728 } }); await page.goto(base + "/en"); await page.waitForLoadState("networkidle");
    assert.deepEqual(await page.locator(".sign b").allInnerTexts(), ["Sara Lind", "Omar Haddad", "Johan Berg"]);
    const crawl = (sel, part) => page.evaluate(async ([q, k]) => { const goal = document.querySelector(q).getBoundingClientRect().top + scrollY - innerHeight * k; for (let y = scrollY; y < goal; y += 30) { scrollTo(0, y); await new Promise(requestAnimationFrame); } }, [sel, part]);
    await crawl(".paper-who", 0.3); await page.waitForTimeout(1400); const cover = await page.evaluate(() => { const r = document.querySelector(".paper-who").getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest(".paper"); }); assert(cover, "something lies over the delivery note");
    const state = () => page.evaluate(() => [...document.querySelectorAll(".plan")].map((e) => e.hasAttribute("data-run")));
    await crawl(".plan", 0.4); await page.waitForTimeout(100); assert.deepEqual(await state(), [true, false, false], "a price moved before it was reached");
    await crawl('.plan[data-plan="enterprise"]', 0.3); await page.waitForTimeout(100); assert.deepEqual(await state(), [true, true, true]); await page.context().close();
  }

  // A short phone, scrolled so the sum is out of sight: a press brings the stamp and the sum on screen.
  {
    const page = await visit({ viewport: { width: 320, height: 640 }, reducedMotion: "reduce" }); await page.goto(base + "/sv"); await page.waitForLoadState("networkidle");
    const inView = () => page.evaluate(() => [".paper-stamp", ".sums .due", ".invoice .step"].every((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 70 && r.bottom <= innerHeight + 1; }));
    await page.locator(".invoice .step").click(); assert(await inView(), "the sum is off screen after the first press");
    await page.locator(".invoice .step").click(); assert(await inView(), "the stamp is off screen after the second press"); await page.context().close();
  }

  // First screen: the thing to try is on it, and the till is not advertised there.
  for (const [width, height] of [[1366, 768], [390, 844], [360, 740]]) for (const l of ["sv", "en"]) {
    const page = await visit({ viewport: { width, height } });
    for (const p of ["", ...SOLUTIONS.map((x) => "/solutions/" + x)]) {
      await page.goto(`${base}/${l}${p}`);
      const text = await page.evaluate(() => document.querySelector(".opening").innerText);
      assert.doesNotMatch(text, /\bkassa|bordskassa|point of sale|\bPOS\b/i, l + p);
    }
    await page.goto(`${base}/${l}`); await page.evaluate(() => document.fonts.ready);
    const seen = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { trial: r(".opening .button.go").bottom, film: innerHeight - r(".film").top }; });
    assert(seen.trial <= height && seen.film >= 240, `first screen at ${width}x${height} ${l}: ${JSON.stringify(seen)}`);
    await page.context().close();
  }
  console.log("first screen: passed");

  // The film: runs by itself, its cards say what is seen, it can be paused, rests off screen, and keeps still if asked to.
  {
    const page = await visit(); await page.goto(base + "/sv");
    const at = () => page.locator(".film video").evaluate((v) => v.currentTime);
    await page.waitForFunction(() => document.querySelector(".film video").currentTime > 1.2 && document.querySelector(".film-play").dataset.playing === "true");
    await page.waitForFunction(() => /[1-5] av 5 kartonger skannade/.test(document.querySelector(".film-card[data-show=true]")?.textContent ?? ""));
    await page.locator(".film video").evaluate((v) => { v.currentTime = 9.3; });
    await page.waitForFunction(() => /Faktura 1042.?2.766,10.kr.*Betald/.test([...document.querySelectorAll(".film-card[data-show=true]")].map((e) => e.textContent).join("")));
    await page.locator(".film-play").focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(150); const still = await at(); await page.waitForTimeout(400); assert.equal(await at(), still, "paused, yet it runs");
    await page.locator(".film-play").click(); await page.waitForTimeout(300); assert.notEqual(await at(), still);
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" })); await page.waitForTimeout(400); const away = await at(); await page.waitForTimeout(400); assert.equal(await at(), away, "it runs while nobody can see it");
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await page.waitForTimeout(500); assert.notEqual(await at(), away, "it does not go on when seen again");
    // Each small picture plays when it is seen.
    await page.locator(".ledger .scene").first().scrollIntoViewIfNeeded(); await page.waitForFunction(() => document.querySelector(".ledger .scene").hasAttribute("data-run"));
    assert.equal(await page.locator(".ledger .scene").count(), 6);
    await page.goto(base + "/sv/modules/inventory"); await page.waitForFunction(() => document.querySelector(".scene.big").hasAttribute("data-run"), null, { timeout: 2500 }); await page.context().close();
    const calm = await visit({ reducedMotion: "reduce" }); await calm.goto(base + "/sv"); await calm.waitForTimeout(500);
    assert(await calm.locator(".film video").evaluate((v) => v.paused && v.currentTime === 0), "it plays although less motion was asked for"); assert(await calm.locator(".film img").evaluate((i) => i.naturalWidth > 0)); await calm.context().close();
  }
  console.log("the film: passed");

  // The pages answer: light goes through what is pressed, the belt follows the scroll, and the next page comes, also by keyboard and
  // from the menu. With less motion asked for, links just open.
  {
    const page = await visit(); await page.goto(base + "/sv"); await page.waitForFunction(() => document.querySelector(".film-play").dataset.playing === "true");
    await page.locator(".try .button.step").click(); await page.waitForSelector(".press-light", { state: "attached" }); await page.waitForSelector(".press-light", { state: "detached", timeout: 4000 });
    const belt = () => page.locator(".belt-goods").first().evaluate((e) => e.style.transform); await page.mouse.wheel(0, 500); await page.waitForTimeout(400); const one = await belt(); await page.mouse.wheel(0, 500); await page.waitForTimeout(300); assert.notEqual(await belt(), one, "the belt stands still");
    const clear = () => page.waitForFunction(() => !document.documentElement.classList.contains("leaving"), null, { timeout: 5000 });
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await page.click('.top-links a[href$="/sv/pricing"]'); await page.waitForURL("**/sv/pricing"); await clear();
    await page.locator('.top-links a[href$="/sv/demo"]').focus(); await page.keyboard.press("Enter"); await page.waitForURL("**/sv/demo"); await clear();
    await page.click(".top .menu-button"); await page.click('dialog.menu a[href$="/sv/modules/pos"]'); await page.waitForURL("**/sv/modules/pos"); await clear(); assert(!(await page.locator("dialog.menu").isVisible()));
    await page.goBack(); await page.waitForURL("**/sv/demo"); await clear(); await page.context().close();
    const quiet = await visit({ reducedMotion: "reduce" }); await quiet.goto(base + "/en"); await quiet.locator(".film-play").click(); await quiet.waitForFunction(() => document.querySelector(".film").hasAttribute("data-ready") && document.querySelector(".film video").currentTime > 0.2); assert.equal(await quiet.locator(".press-light").count(), 0);
    await quiet.click('.top-links a[href$="/en/pricing"]'); await quiet.waitForURL("**/en/pricing"); await quiet.context().close();
  }
  console.log("pages that answer: passed");

  // With "reduce motion" nothing moves; without JavaScript the finished invoice is there to read.
  {
    const calm = await visit({ reducedMotion: "reduce" }); await calm.goto(base + "/en");
    assert.equal(await calm.locator(".paper-stamp span").evaluate((e) => getComputedStyle(e).transitionDuration), "0s"); await calm.context().close();
    const plain = await visit({ javaScriptEnabled: false }); await plain.goto(base + "/en");
    assert(await plain.locator("h1").isVisible()); assert(await plain.locator(".sums .due").isVisible(), "no invoice without JavaScript");
    assert(await plain.locator(".paper tbody td:last-child").first().isVisible()); assert(!(await plain.locator(".invoice .step").isVisible())); assert(!(await plain.locator(".paper-foot .sign").isVisible()));
    assert(await plain.locator('header a[href$="/auth/login"]').isVisible()); await plain.context().close();
  }
  console.log("fallbacks: passed");

  // Keyboard only: skip link, menu opens, stays inside, closes with Escape, focus comes back.
  {
    const page = await visit(); await page.goto(base + "/en/pricing"); await page.waitForTimeout(500);
    const focused = () => page.evaluate(() => document.activeElement.textContent.trim());
    await page.keyboard.press("Tab"); assert.equal(await focused(), "Skip to the content");
    await page.locator(".top .menu-button").focus(); await page.keyboard.press("Enter"); assert(await page.locator("dialog.menu").isVisible());
    for (let i = 0; i < 30; i++) { await page.keyboard.press("Tab"); assert(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest("dialog.menu")), "focus left the menu"); }
    await page.keyboard.press("Escape"); assert(!(await page.locator("dialog.menu").isVisible())); assert.equal(await focused(), "Menu");
    // Prices change with the period, from the real list.
    assert.match(await page.locator("[data-plan=professional] .plan-price").textContent(), /€149/); await page.click(".switch button:nth-child(2)"); assert.match(await page.locator("[data-plan=professional] .plan-price").textContent(), /€119/);
    assert.match(await page.locator("[data-plan=professional] a").getAttribute("href"), /\/en\/auth\/signup\?plan=professional$/);
    // The other language of the same page.
    assert.equal(await page.locator(".top :is(.top-other, .top-languages a:not([aria-current])):visible").count(), 1, "the other language is not in the bar");
    await page.click(".top .menu-button"); assert.match(await page.locator("dialog.menu .languages a").first().getAttribute("href"), /\/sv\/pricing$/);
    await page.context().close();
    // On a phone the menu leads to the other pages, and logging in and signing up are in it.
    const phone = await visit({ viewport: { width: 320, height: 640 } }); await phone.goto(base + "/sv");
    await phone.click(".top .menu-button"); assert(await phone.locator('dialog.menu a[href$="/sv/auth/login"]').isVisible()); assert(await phone.locator('dialog.menu a[href$="/sv/auth/signup"]').isVisible());
    await phone.click('dialog.menu a[href="/sv/pricing"]'); await phone.waitForURL("**/sv/pricing"); await phone.context().close();
  }
  console.log("keyboard, menu and prices: passed");

  // The demo form, on its page and on top of the first page. The request is caught here: nothing is sent.
  {
    const page = await visit({ viewport: { width: 390, height: 844 } }), sent = [];
    await page.route("**/api/lead", (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); });
    for (const open of [async () => page.goto(base + "/sv/demo"), async () => { await page.goto(base + "/sv"); await page.waitForTimeout(800); await page.click(".opening .marquee .button.line"); }]) {
      await open(); const form = page.locator("form:visible");
      await form.locator("button[type=submit]").click(); assert.equal(await page.locator(".form-done").count(), 0, "an empty form was sent");
      await form.locator("[name=name]").fill("Test Person"); await form.locator("[name=company]").fill("Test AB"); await form.locator("[name=email]").fill("test@example.com"); await form.locator("[name=size][value='6-20']").check();
      await form.locator("button[type=submit]").click(); await page.waitForSelector(".form-done");
    }
    assert.equal(sent.length, 2); assert.equal(sent[1].company, "Test AB"); await page.context().close();
  }
  console.log("demo form: passed");

  // The dialog opened from the band at the end has a title you can read, and a
  // form the site cannot accept says what to check, not that sending failed.
  {
    const page = await visit(); await page.route("**/api/lead", (r) => r.fulfill({ json: { ok: true } }));
    await page.goto(base + "/en"); await page.locator(".end button.line").click();
    const colours = await page.locator(".end dialog h2").evaluate((h) => [getComputedStyle(h).color, getComputedStyle(h.closest("dialog")).backgroundColor]);
    assert.notEqual(colours[0], "rgb(255, 255, 255)", `white title on ${colours[1]}`);
    const form = page.locator("form:visible");
    await form.locator("[name=name]").fill("   "); await form.locator("[name=company]").fill("Test AB"); await form.locator("[name=email]").fill("test@example.com"); await form.locator("[name=size][value='6-20']").check();
    await form.locator("button[type=submit]").click();
    assert.match(await form.locator(".field-problem").innerText(), /Enter your name/); assert.equal(await form.locator("[name=name]").evaluate((e) => document.activeElement === e && e.getAttribute("aria-invalid")), "true");
    await form.locator("[name=name]").fill("Test Person"); assert.equal(await form.locator(".field-problem").count(), 0, "the message stays although the field is right");
    // Everything empty: every field says so itself, in the page's language, and the browser says nothing.
    await page.goto(base + "/sv/demo"); await page.locator("form:visible button[type=submit]").click(); assert.equal(await page.locator("form").first().evaluate((f) => f.noValidate), true);
    assert.deepEqual(await page.locator(".field-problem").allInnerTexts(), ["Skriv ditt namn", "Skriv företagets namn", "Skriv din e-postadress", "Välj hur många ni är"]);
    await page.locator("form:visible [name=email]").fill("anna@foretag"); assert.match((await page.locator(".field-problem").allInnerTexts()).join(), /ser inte rätt ut/); await page.context().close();
    console.log("dialog title and invalid fields: passed");
  }

  // Faults from the Also checked.
  {
    const phone = await visit({ viewport: { width: 390, height: 844 } }); await phone.route("**/api/lead", (r) => r.fulfill({ json: { ok: true } }));
    // Sent: the thank-you has the focus and is on screen. The privacy policy is a step from the send button.
    await phone.goto(base + "/en/demo"); const form = phone.locator("form:visible");
    assert.equal(await form.locator('.send a[href="/en/legal/privacy"]').count(), 1);
    await form.locator("[name=name]").fill("Test Person"); await form.locator("[name=company]").fill("Test AB"); await form.locator("[name=email]").fill("test@example.com"); await form.locator("[name=size][value='6-20']").check();
    await form.locator("button[type=submit]").click(); await phone.waitForSelector(".form-done");
    assert(await phone.locator(".form-done").evaluate((e) => { const r = e.getBoundingClientRect(); return document.activeElement === e && r.top >= 70 && r.bottom <= innerHeight; }), "the thank-you has no focus or is off screen");
    // The comparison keeps its column names under the top bar, and does not repeat the limits of the plan blocks.
    await phone.goto(base + "/en/pricing");
    assert.equal(await phone.locator(".compare .repeated:visible").count(), 0); assert(await phone.locator('.compare th:text-is("Customers")').isVisible());
    await phone.locator('.compare th:text-is("API access")').evaluate((e) => e.scrollIntoView({ block: "center" }));
    const heading = await phone.locator(".compare thead th").nth(2).evaluate((e) => { const r = e.getBoundingClientRect(); return { top: r.top, seen: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e }; });
    assert(heading.seen && heading.top >= 70 && heading.top < 90, `column names are not kept in view: ${JSON.stringify(heading)}`);
    // The menu begins with the four things people come for, and no two entries collide.
    await phone.click(".top .menu-button");
    const links = await phone.locator("dialog.menu .menu-lists a").evaluateAll((all) => all.map((a) => { const r = a.getBoundingClientRect(); return { href: a.getAttribute("href"), top: r.top, bottom: r.bottom }; }));
    assert.match(links.slice(0, 4).map((x) => x.href).join(" "), /\/en\/pricing \/en\/demo \S+\/auth\/login \S+\/auth\/signup$/);
    for (let i = 1; i < links.length; i++) assert(links[i].top >= links[i - 1].bottom - 0.5, `${links[i].href} collides`);
    await phone.context().close();
    // Plans stack up to 1100 px and stand side by side above it; the footer is two by two on a tablet.
    for (const [width, columns] of [[1024, 1], [1280, 3]]) {
      const page = await visit({ viewport: { width, height: 800 } }); await page.goto(base + "/sv/pricing");
      assert.equal(await page.locator(".plan").evaluateAll((all) => new Set(all.map((e) => Math.round(e.getBoundingClientRect().left))).size), columns, `plans at ${width}`);
      if (width === 1024) assert.equal(await page.locator(".foot-lists > *").evaluateAll((all) => new Set(all.map((e) => Math.round(e.getBoundingClientRect().left))).size), 2);
      await page.context().close();
    }
    // Every module page offers a demo next to the trial.
    const page = await visit();
    for (const m of MODULES) { await page.goto(`${base}/sv/modules/${m}`); assert.equal(await page.locator(".opening .say button.line").count(), 1, m); }
    await page.context().close();
    console.log("Also checked: passed");
  }

  // A lost connection while sending: the visitor is told, and what they typed stays.
  {
    const page = await visit(); await page.route("**/api/lead", (r) => r.abort()); await page.goto(base + "/en/demo");
    const before = errors.length; const form = page.locator("form:visible");
    await form.locator("[name=name]").fill("Test Person"); await form.locator("[name=company]").fill("Test AB"); await form.locator("[name=email]").fill("test@example.com"); await form.locator("[name=size][value='6-20']").check();
    await form.locator("button[type=submit]").click(); await page.waitForSelector(".form-error");
    assert.equal(await form.locator("[name=company]").inputValue(), "Test AB");
    errors.splice(before); await page.context().close(); // the browser logs the refused request itself
    console.log("lost connection: passed");
  }

  // Automatic accessibility rules (WCAG 2.1 A and AA) on every page, both languages.
  {
    const { default: AxeBuilder } = await import("@axe-core/playwright"), found = [];
    const page = await visit({ reducedMotion: "reduce" });
    for (const l of ["sv", "en"]) for (const p of PATHS) {
      await page.goto(`${base}/${l}${p}`);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of violations) found.push(`${l}${p} ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
    }
    await page.context().close(); assert.deepEqual(found, []);
    console.log("accessibility rules: passed");
  }

  // The server must own up when it cannot pass a request on. Only run where the product's address is a dead one.
  if (process.env.APP_API_URL?.startsWith("http://127.0.0.1:")) {
    const page = await visit(); await page.goto(base + "/en/demo");
    const res = await page.request.post(base + "/api/lead", { data: { name: "Test Person", company: "Test AB", email: "test@example.com", size: "6-20" } });
    assert.equal(res.status(), 502, "a request that went nowhere was reported as sent");
    const plain = await page.request.post(base + "/api/lead", { headers: { "content-type": "text/plain" }, data: JSON.stringify({ name: "A", company: "B", email: "test@example.com", size: "6-20" }) });
    assert.equal(plain.status(), 415, "plain text was accepted");
    const huge = await page.request.post(base + "/api/lead", { data: { name: "A", company: "B", email: "test@example.com", size: "6-20", message: "x".repeat(20000) } });
    assert.equal(huge.status(), 413, "an oversized request was read");
    assert.equal((await res.json()).ok, false); await page.context().close();
    console.log("demo request that cannot be passed on: passed");
  }
  assert.deepEqual([...new Set(errors)], []);
  await browser.close(); console.log("no errors in the browser's log");
})().catch((e) => { console.error(e); process.exit(1); });
