const test = require("node:test");
const assert = require("node:assert/strict");
const c = require("../common.js");

const release = (title, extra = {}) => ({ title, guid: title, ...extra });

const scene = {
  studio: "Acme Studio",
  parentStudio: "Acme Group",
  females: ["Jane Doe", "Mary Major"],
  femaleAliasNames: ["Janie D", "Mary Major"],
  femaleNameSets: [
    c.performerNameSet("Jane Doe", "Janie D", ["JD", "Jane Q Doe", "Janeybird"]),
    c.performerNameSet("Mary Major", null, [])
  ],
  title: "Weekend Getaway",
  date: "2026-09-10"
};

test("normalizeForMatch lowercases and drops everything but letters and digits", () => {
  assert.equal(c.normalizeForMatch("Jane Doe's 26.09.10 [1080p]"), "janedoes260910" + "1080p");
  assert.equal(c.normalizeForMatch(null), "");
});

test("normalizeForMatch folds accents and keeps non-Latin scripts", () => {
  assert.equal(c.normalizeForMatch("Zoë Doll"), c.normalizeForMatch("Zoe.Doll"));
  assert.equal(c.normalizeForMatch("Straße"), "strasse");
  assert.notEqual(c.normalizeForMatch("ピーチ"), "");
});

test("accented performer names match their unaccented spelling in releases", () => {
  const s = { ...scene, femaleNameSets: [c.performerNameSet("Zoë Doll", null, [])] };
  assert.ok(c.matchedCriteria(release("Zoe.Doll.XXX.1080p"), s).includes("Performer"));
});

test("a studio name that normalizes to nothing never matches", () => {
  const s = { ...scene, studio: "★", parentStudio: "" };
  assert.ok(!c.matchedCriteria(release("Anything.Else.26.09.10"), s).includes("Studio"));
  assert.ok(!c.hayHas("anything", ""));
});

test("a non-Latin studio only matches releases that carry it", () => {
  const s = { ...scene, studio: "ピーチ", parentStudio: "" };
  assert.ok(!c.matchedCriteria(release("Other.Studio.26.09.10"), s).includes("Studio"));
  assert.ok(c.matchedCriteria(release("ピーチ 26.09.10"), s).includes("Studio"));
});

test("formatDateYYMMDD matches release naming", () => {
  assert.equal(c.formatDateYYMMDD("2026-09-10"), "26.09.10");
  assert.equal(c.formatDateYYMMDD("2026-09-10T00:00:00Z"), "26.09.10");
  assert.equal(c.formatDateYYMMDD(""), "");
});

test("cleanTitle drops asides and punctuation", () => {
  assert.equal(c.cleanTitle("Weekend Getaway (Part 2): The Return!"), "Weekend Getaway The Return");
});

test("cleanSelectionText normalizes filenames, forum lines and plain text alike", () => {
  const cases = {
    "Studio.Performer.Name.26.09.10.XXX.1080p.mp4": "Studio Performer Name 26 09 10",
    "[Studio] Performer - Scene Title": "Studio Performer Scene Title",
    "Performer - Scene Title": "Performer Scene Title",
    "Studio.Name.Performer.One.and.Performer.Two.WEB-DL.x264-GROUP.mkv": "Studio Name Performer One and Performer Two GROUP",
    "just a half-remembered title": "just a half remembered title",
    "   ": ""
  };
  for (const [input, expected] of Object.entries(cases)) {
    assert.equal(c.cleanSelectionText(input), expected, input);
  }
});

test("mergeResults dedupes by guid, falling back to indexer + title", () => {
  const merged = c.mergeResults([
    [{ guid: "a" }, { guid: "b" }],
    [{ guid: "b" }, { indexer: "x", title: "t" }, { indexer: "x", title: "t" }]
  ]);
  assert.equal(merged.length, 3);
});

test("resolutionOf buckets releases", () => {
  assert.equal(c.resolutionOf(release("Scene.2160p")), "2160p");
  assert.equal(c.resolutionOf(release("Scene.4K")), "2160p");
  assert.equal(c.resolutionOf(release("Scene.1080p")), "1080p");
  assert.equal(c.resolutionOf(release("Scene.720p")), "720p");
  assert.equal(c.resolutionOf(release("Scene.480p")), "480p");
  assert.equal(c.resolutionOf(release("Scene")), "other");
});

test("matchedCriteria reports each matching criterion", () => {
  const r = release("AcmeStudio.26.09.10.Jane.Doe.Weekend.Getaway.XXX.1080p");
  assert.deepEqual(c.matchedCriteria(r, scene), ["Studio", "Performer", "Title", "Date"]);
  assert.deepEqual(c.matchedCriteria(release("Unrelated.Release.1080p"), scene), []);
});

test("the parent studio counts as a Studio hit, never as a hit of its own", () => {
  assert.deepEqual(c.matchedCriteria(release("AcmeGroup.Something"), scene), ["Studio"]);
  assert.deepEqual(c.matchedCriteria(release("AcmeStudio.AcmeGroup.Something"), scene), ["Studio"]);
});

test("performerNameSet keeps primary and credited names, and only distinctive aliases", () => {
  assert.deepEqual(
    c.performerNameSet("Jane Doe", "Janie D", ["JD", "Mia", "Jane Q Doe", "Janeybird", "jane doe"]),
    ["janedoe", "janied", "janeqdoe", "janeybird"]
  );
  assert.deepEqual(c.performerNameSet("Mia", null, []), ["mia"]);
});

test("countPerformers counts each cast member once, via any of her names", () => {
  assert.equal(c.countPerformers(c.releaseHay(release("Unrelated")), scene), 0);
  assert.equal(c.countPerformers(c.releaseHay(release("Jane.Doe.and.Someone")), scene), 1);
  assert.equal(c.countPerformers(c.releaseHay(release("Janie.D.and.Jane.Doe")), scene), 1);
  assert.equal(c.countPerformers(c.releaseHay(release("Janeybird.and.Mary.Major")), scene), 2);
  assert.equal(c.countPerformers(c.releaseHay(release("JD.and.Nobody")), scene), 0);
});

test("the Performer criterion matches on any alias, not just the first", () => {
  assert.ok(c.matchedCriteria(release("Acme.Jane.Q.Doe.1080p"), scene).includes("Performer"));
});

test("matchesTitle accepts the whole title or enough of its significant words", () => {
  const long = { ...scene, title: "Jane's Big Weekend Getaway Adventure" };
  const hay = (t) => c.releaseHay(release(t));
  assert.deepEqual(c.titleWords(long.title), ["jane", "weekend", "getaway", "adventure"]);
  assert.ok(c.matchesTitle(hay("Acme.Janes.Big.Weekend.Getaway.Adventure.1080p"), long), "whole title");
  assert.ok(c.matchesTitle(hay("Acme.26.09.10.Jane.Weekend.Getaway.1080p"), long), "truncated: 3 of 4 words");
  assert.ok(!c.matchesTitle(hay("Acme.Jane.Doe.Adventure.1080p"), long), "2 of 4 words is below 60%");
  assert.ok(!c.matchesTitle(hay("Acme.Weekend.1080p"), { ...scene, title: "" }), "no title never matches");
});

test("matchesTitle falls back to the whole title when it has no significant words", () => {
  const stop = { ...scene, title: "Just With Them" };
  assert.deepEqual(c.titleWords(stop.title), []);
  assert.ok(c.matchesTitle(c.releaseHay(release("Just.With.Them.1080p")), stop));
  assert.ok(!c.matchesTitle(c.releaseHay(release("With.Them.1080p")), stop));
});

test("sortResults breaks score ties by how much of the cast a release names", () => {
  const sorted = c.sortResults([
    release("Acme.Jane.Doe.1080p", { seeders: 99 }),
    release("Acme.Jane.Doe.Mary.Major.1080p", { seeders: 1 })
  ], scene).map((r) => r.title);
  assert.deepEqual(sorted, ["Acme.Jane.Doe.Mary.Major.1080p", "Acme.Jane.Doe.1080p"]);
});

test("sortResults ranks by resolution, then score, then seeders", () => {
  const sorted = c.sortResults([
    release("Jane.Doe.720p", { seeders: 100 }),
    release("Jane.Doe.26.09.10.1080p", { seeders: 1 }),
    release("Jane.Doe.1080p", { seeders: 50 }),
    release("Jane.Doe.1080p.again", { seeders: 5 })
  ], scene).map((r) => r.title);
  assert.deepEqual(sorted, ["Jane.Doe.26.09.10.1080p", "Jane.Doe.1080p", "Jane.Doe.1080p.again", "Jane.Doe.720p"]);
});

test("pruneGrabbed drops expired entries without mutating its input", () => {
  const day = 86400000;
  const grabbed = { old: 0, recent: 89 * day, fresh: 90 * day };
  assert.deepEqual(c.pruneGrabbed(grabbed, 90 * day, 90 * day), { recent: 89 * day, fresh: 90 * day });
  assert.equal(Object.keys(grabbed).length, 3);
  assert.deepEqual(c.pruneGrabbed(undefined, 0, day), {});
});

test("sortByAgeProximity puts the closest publish date first and unknown dates last", () => {
  const sorted = c.sortByAgeProximity([
    release("none"),
    release("far", { publishDate: "2027-01-01" }),
    release("near", { publishDate: "2026-09-12" })
  ], scene).map((r) => r.title);
  assert.deepEqual(sorted, ["near", "far", "none"]);
  assert.equal(c.ageLabel(release("near", { publishDate: "2026-09-12" }), scene), "2d from scene date");
  assert.equal(c.ageLabel(release("none"), scene), "publish date unknown");
});

test("sidebarPerformers takes the first two female performers that have an ID, in order", () => {
  const appearances = [
    { performer: { id: "m1", name: "Male Lead", gender: "MALE" } },
    { performer: { id: "f1", name: "Jane Doe", gender: "FEMALE" } },
    { performer: { name: "No Id", gender: "FEMALE" } },
    { performer: { id: "f1", name: "Jane Doe", gender: "FEMALE" } },
    { performer: { id: "t1", name: "Tess", gender: "TRANSGENDER_FEMALE" } },
    { performer: { id: "f2", name: "Third", gender: "FEMALE" } }
  ];
  assert.deepEqual(c.sidebarPerformers(appearances), [
    { id: "f1", name: "Jane Doe" },
    { id: "t1", name: "Tess" }
  ]);
  assert.deepEqual(c.sidebarPerformers(null), []);
  assert.deepEqual(c.sidebarPerformers([{ performer: null }]), []);
});

test("stashSceneLabel falls back to the file name, then the scene ID", () => {
  assert.equal(c.stashSceneLabel({ id: "7", title: "Weekend Getaway", files: [{ basename: "x.mp4" }] }), "Weekend Getaway");
  assert.equal(c.stashSceneLabel({ id: "7", title: "", files: [{ basename: "x.mp4" }] }), "x.mp4");
  assert.equal(c.stashSceneLabel({ id: "7", title: null, files: [] }), "Scene 7");
});

test("stashMarkerPattern: the Stash host for any port; nothing for a missing or odd URL", () => {
  assert.equal(c.stashMarkerPattern("http://192.168.1.10:9999"), "http://192.168.1.10/*");
  assert.equal(c.stashMarkerPattern(" https://stash.example.org/stash/ "), "https://stash.example.org/*");
  assert.equal(c.stashMarkerPattern(""), null);
  assert.equal(c.stashMarkerPattern("localhost:9999"), null, "no scheme: not a URL Firefox can match");
  assert.equal(c.stashMarkerPattern("ftp://host"), null);
  assert.equal(c.AUTO_SEARCH_HASH, "#stasharr-search");
});

test("radar: the shared custom field, read and dated in local time", () => {
  assert.equal(c.RADAR_FIELD, "radar");
  assert.equal(c.radarSince({ radar: "2026-10-27" }), "2026-10-27");
  assert.equal(c.radarSince({ radar: "soon" }), null);
  assert.equal(c.radarSince(null), null);
  assert.equal(c.localIsoDate(new Date(2026, 0, 5, 23, 30)), "2026-01-05");
});

test("the hits denominator is 4 with or without a parent studio", () => {
  assert.equal(c.applicableCriteria(scene).length, 4);
  assert.equal(c.applicableCriteria({ ...scene, parentStudio: "" }).length, 4);
});

test("autoPickRelease takes the top-ranked release with every applicable hit", () => {
  const noParent = { ...scene, parentStudio: "" };
  const full720 = release("AcmeStudio.26.09.10.Jane.Doe.Weekend.Getaway.720p");
  const full1080 = release("AcmeStudio.26.09.10.Jane.Doe.Weekend.Getaway.1080p");
  const partial2160 = release("AcmeStudio.26.09.10.Jane.Doe.2160p");
  assert.equal(c.autoPickRelease([full720, partial2160, full1080], noParent), full1080);
  // A parent studio doesn't raise the bar.
  assert.equal(c.autoPickRelease([full720, full1080], scene), full1080);
  assert.equal(c.autoPickRelease([], noParent), null);
});

test("hostPattern: http(s) host for any port, nothing else", () => {
  assert.equal(c.hostPattern("http://10.10.1.5:9696"), "http://10.10.1.5/*");
  assert.equal(c.hostPattern("https://prowlarr.example.org/sub/"), "https://prowlarr.example.org/*");
  assert.equal(c.hostPattern("javascript:alert(1)"), null);
  assert.equal(c.hostPattern("file:///etc/passwd"), null);
  assert.equal(c.hostPattern(""), null);
});

test("isCleartextRemote: plain http off this machine only", () => {
  assert.equal(c.isCleartextRemote("http://10.10.1.5:9696"), true);
  assert.equal(c.isCleartextRemote("http://stash.lan"), true);
  assert.equal(c.isCleartextRemote("https://10.10.1.5:9696"), false);
  assert.equal(c.isCleartextRemote("http://localhost:9696"), false);
  assert.equal(c.isCleartextRemote("http://127.0.0.1:9999"), false);
  assert.equal(c.isCleartextRemote("http://[::1]:9999"), false);
  assert.equal(c.isCleartextRemote(""), false);
});

test("isTrustedSender: own pages and stashdb.org only", () => {
  const id = "{ext}";
  const base = "moz-extension://abc/";
  assert.equal(c.isTrustedSender({ id, url: "moz-extension://abc/options.html" }, id, base), true);
  assert.equal(c.isTrustedSender({ id, url: "https://stashdb.org/scenes/1" }, id, base), true);
  assert.equal(c.isTrustedSender({ id, url: "https://evil.example/" }, id, base), false, "picker.js page");
  assert.equal(c.isTrustedSender({ id, url: "http://10.10.1.5:9999/" }, id, base), false, "Stash page");
  assert.equal(c.isTrustedSender({ id, url: "https://stashdb.org.evil.example/" }, id, base), false);
  assert.equal(c.isTrustedSender({ id: "{other}", url: "https://stashdb.org/" }, id, base), false);
  assert.equal(c.isTrustedSender(null, id, base), false);
});

test("releaseInfoUrl keeps only http(s) links", () => {
  assert.equal(c.releaseInfoUrl({ infoUrl: "https://nzbgeek.info/geekseek.php?guid=abc" }), "https://nzbgeek.info/geekseek.php?guid=abc");
  assert.equal(c.releaseInfoUrl({ infoUrl: "http://x.test/a" }), "http://x.test/a");
  assert.equal(c.releaseInfoUrl({ infoUrl: "javascript:alert(1)" }), "");
  assert.equal(c.releaseInfoUrl({ infoUrl: "not a url" }), "");
  assert.equal(c.releaseInfoUrl({}), "");
  assert.equal(c.releaseInfoUrl(null), "");
});
