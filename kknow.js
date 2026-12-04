// KKAFIO on kknow.cc: puts a Telegram button on forum posts (thread pages and search results) that were also posted in the public
// kknow Telegram channel. The button opens that message in Telegram Web.
//
// The data is lookup.json (kk-author-scraper), kept in chrome.storage.local["lookup"] by
// background.js. Section used: telegram.kknow = { chat: "kknowcc", posts: { "<kknow post id>": <message id> } }.
// The link is https://t.me/<chat>/<message id>.
(() => {
  const CHAT = /^[A-Za-z][A-Za-z0-9_]{3,31}$/; // the file comes from the network: validate it
  const MARK = "kkafioTg";
  // The Telegram channel mirrors only the card sharing request thread (thread 6); post ids from
  // any other thread must never get a button.
  const THREAD_ID = "6";
  const THREAD_LINK = new RegExp("/threads/[^/?#]*\\." + THREAD_ID + "(?:/|$)");
  const inThread = () => document.documentElement.getAttribute("data-content-key") === "thread-" + THREAD_ID;

  let chat = "";
  let posts = new Map(); // post id (string) -> message id (string)
  let ready = false;
  let timer = 0;

  function ingest(lookup) {
    const k = lookup && lookup.telegram && lookup.telegram.kknow;
    const m = new Map();
    if (k && typeof k === "object" && typeof k.chat === "string" && CHAT.test(k.chat) && k.posts && typeof k.posts === "object") {
      for (const id of Object.keys(k.posts)) {
        const v = k.posts[id];
        if (/^\d{1,10}$/.test(id) && Number.isInteger(v) && v > 0 && v < 1e10) m.set(id, String(v));
      }
      chat = k.chat;
    }
    posts = m;
    ready = true;
    // forget what was done so buttons follow a changed file (buttons are rebuilt, not duplicated)
    document.querySelectorAll(".kkafio-tg-li").forEach((el) => el.remove());
    document.querySelectorAll("[data-kkafio-tg]").forEach((el) => delete el.dataset[MARK]);
    schedule();
  }

  function load() {
    chrome.storage.local.get({ lookup: null }, (d) => { if (d.lookup) ingest(d.lookup); });
    // background.js refreshes the file at most every few hours; this only wakes it up
    try { chrome.runtime.sendMessage({ type: "kkafio-lookup-refresh" }, () => void chrome.runtime.lastError); } catch {}
  }
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === "local" && c.lookup && c.lookup.newValue) ingest(c.lookup.newValue);
  });

  // t.me links only reach the t.me landing page: ask background.js to open Telegram Web instead
  // (it reuses an open Telegram Web tab). If it can't be reached the link opens as a normal link.
  function bind(a, url) {
    const go = (e) => {
      if (e.type === "click" ? e.button !== 0 : e.button !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      const fallback = () => { try { window.open(url, "_blank", "noopener,noreferrer"); } catch {} };
      try {
        chrome.runtime.sendMessage({ type: "kkafio-open-tg", url }, (ok) => {
          if (chrome.runtime.lastError || !ok) fallback();
        });
      } catch { fallback(); }
    };
    a.addEventListener("click", go, true);
    a.addEventListener("auxclick", go, true);
  }

  function makeButton(postId, msgId, cls) {
    const url = "https://t.me/" + encodeURIComponent(chat) + "/" + msgId;
    const li = document.createElement("li");
    li.className = "kkafio-tg-li";
    const a = document.createElement("a");
    a.className = "kkafio-tg-btn " + cls;
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.title = t("kknowTgButton");
    a.setAttribute("aria-label", t("kknowTgButton"));
    const img = document.createElement("img");
    img.className = "kkafio-tg-icon";
    img.alt = "Telegram";
    img.draggable = false;
    img.src = chrome.runtime.getURL("icons/sites/telegram.png");
    a.appendChild(img);
    bind(a, url);
    li.appendChild(a);
    return li;
  }

  function process() {
    timer = 0;
    if (!ready || !posts.size) return;
    const articles = inThread() ? document.querySelectorAll('article.message[data-content^="post-"]') : [];
    for (const art of articles) {
      if (art.dataset[MARK]) continue;
      const id = art.getAttribute("data-content").slice(5);
      const bar = art.querySelector(".message-attribution-opposite");
      if (!bar) continue; // not fully rendered: look again on the next change
      art.dataset[MARK] = "1";
      const msg = posts.get(id);
      if (!msg || bar.querySelector(".kkafio-tg-li")) continue;
      bar.insertBefore(makeButton(id, msg, "message-attribution-gadget"), bar.firstElementChild);
    }

    // search results (/search/...): one row per post, the post id is in the title link
    const rows = document.querySelectorAll("li.block-row:not([data-kkafio-tg])");
    for (const row of rows) {
      const link = row.querySelector('.contentRow-title a[href*="post-"], .contentRow-title a[href*="/posts/"]');
      const list = row.querySelector(".contentRow-minor .listInline");
      if (!link || !list) continue; // not a post result, or not fully rendered
      row.dataset[MARK] = "1";
      if (!THREAD_LINK.test(link.getAttribute("href") || "")) continue; // a post of another thread
      const m = (link.getAttribute("href") || "").match(/post-(\d+)|\/posts\/(\d+)/);
      const id = m && (m[1] || m[2]);
      const msg = id && posts.get(id);
      if (!msg || list.querySelector(".kkafio-tg-li")) continue;
      list.appendChild(makeButton(id, msg, "kkafio-tg-result"));
    }
  }

  function schedule() {
    if (!timer) timer = setTimeout(process, 100);
  }

  // XenForo loads more posts without a page load (ajax paging, quick reply, previews)
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  load();
  schedule();
})();
