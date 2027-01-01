"use strict";

// Opens blog articles and portfolio projects inside their own panels. Each one
// is also a real page at /blog/<slug>/ or /portfolio/<slug>/ with the same
// layout, so this only saves the page load: if anything here fails, the link
// still works.
//
// Loaded before script.js, whose router calls showArticle and closeArticle.

// One entry per section that opens articles. `list` is null on an article's own
// page, which ships without the cards.
const articlePanels = ["blog", "portfolio"].map(function (name) {
  return {
    name: name,
    path: new RegExp("^/" + name + "/[^/]+/?$"),
    list: document.querySelector('[data-article-list="' + name + '"]'),
    post: document.querySelector('[data-article="' + name + '"]'),
    listScroll: 0,
  };
});
const blogPanel = articlePanels[0];
const isHomepage = Boolean(blogPanel.list);

/** The panel an article path opens in; undefined for any other path. */
const panelForPath = function (path) {
  return articlePanels.find(function (panel) {
    return panel.path.test(path);
  });
};

// a copy button on every code block
const addCopyButtons = function (root) {
  if (!navigator.clipboard) return;

  root.querySelectorAll(".post-body pre").forEach(function (pre) {
    const wrapper = document.createElement("div");
    wrapper.className = "code-block";
    pre.replaceWith(wrapper);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "code-copy";
    button.textContent = "Copy";
    button.setAttribute("aria-live", "polite");

    let reset;
    const report = function (label) {
      button.textContent = label;
      clearTimeout(reset);
      reset = setTimeout(function () {
        button.textContent = "Copy";
      }, 2000);
    };

    button.addEventListener("click", function () {
      navigator.clipboard.writeText(pre.textContent.replace(/\n$/, "")).then(
        function () {
          report("Copied");
        },
        function () {
          report("Failed");
        },
      );
    });

    wrapper.append(button, pre);
  });
};

// path -> { title, element }, so Back and Forward are instant
const articles = new Map();

const loadArticle = async function (path) {
  if (articles.has(path)) return articles.get(path);

  const response = await fetch(path);
  if (!response.ok) throw new Error("Article returned " + response.status);

  const page = new DOMParser().parseFromString(
    await response.text(),
    "text/html",
  );
  const element = page.querySelector("[data-article] > .post");
  if (!element) throw new Error("No article in " + path);

  const article = { title: page.title, element: document.adoptNode(element) };
  addCopyButtons(article.element);
  articles.set(path, article);
  return article;
};

// The list is split into pages. The cards are all in the HTML; only the current
// page's are shown. Page 1 is /#blog, the rest are /#blog/<number>.
const listCards = document.querySelectorAll("[data-list-page]");
const listPagination = document.querySelector("[data-blog-pagination]");
const listPageCount = listCards.length
  ? Number(listCards[listCards.length - 1].dataset.listPage)
  : 1;
let listPage = 1;

const listHref = function (number) {
  return number === 1 ? "/#blog" : "/#blog/" + number;
};

/** The list page named by the address; anything invalid means page 1. */
const listPageFromHash = function () {
  const match = /^#blog\/(\d+)$/i.exec(window.location.hash);
  const number = match ? Number(match[1]) : 1;
  return number >= 1 && number <= listPageCount ? number : 1;
};

const setStep = function (step, number) {
  const isAvailable = number >= 1 && number <= listPageCount;
  if (isAvailable) {
    step.setAttribute("href", listHref(number));
    step.removeAttribute("aria-disabled");
  } else {
    step.removeAttribute("href");
    step.setAttribute("aria-disabled", "true");
  }
};

/** Show one page of cards. Returns true if that changed the page. */
const showListPage = function (number) {
  if (number === listPage || !listPagination) return false;

  // the controls are about to change under the keyboard user who pressed them
  const hadFocus = listPagination.contains(document.activeElement);
  let firstCard = null;

  listCards.forEach(function (card) {
    card.hidden = Number(card.dataset.listPage) !== number;
    if (!card.hidden && !firstCard) firstCard = card;
  });

  listPagination.querySelectorAll("[data-list-link]").forEach(function (link) {
    if (Number(link.dataset.listLink) === number) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
  setStep(listPagination.querySelector("[data-list-prev]"), number - 1);
  setStep(listPagination.querySelector("[data-list-next]"), number + 1);
  listPagination.querySelector("[data-list-status]").textContent =
    "Page " + number + " of " + listPageCount;

  listPage = number;
  if (hadFocus) firstCard.querySelector("a").focus({ preventScroll: true });
  return true;
};

// On narrow screens the contact card sits above the panel; skip past it when it
// is tall enough to push the panel down.
const scrollToPanel = function (panel) {
  const section = panel.post.closest("[data-page]");
  const top = section.getBoundingClientRect().top + window.scrollY;
  window.scrollTo(0, top > 200 ? top - 12 : 0);
};

// bumped on every navigation, so a slow response can't replace a newer choice
let latestRequest = 0;
// the article on screen: { panel, path }
let openArticle = null;

const setLoading = function (isLoading) {
  document.documentElement.classList.toggle("is-loading", isLoading);
};

/** Show an article in its panel. `push` adds a history entry for it. */
const showArticle = async function (path, push) {
  const panel = panelForPath(path);
  const request = ++latestRequest;
  let article;

  setLoading(true);
  try {
    article = await loadArticle(path);
  } catch (error) {
    // fall back to a normal page load
    if (request === latestRequest) window.location.assign(path);
    return;
  }
  if (request !== latestRequest) return;
  setLoading(false);

  // coming from the other section's article
  if (openArticle && openArticle.panel !== panel) closeArticle();

  if (panel.list && !panel.list.hidden) {
    panel.listScroll = window.scrollY;
    panel.list.hidden = true;
  }
  if (push) window.history.pushState(null, "", path);

  openArticle = { panel: panel, path: path };
  panel.post.replaceChildren(article.element);
  panel.post.hidden = false;
  showPage(panel.name);
  document.title = article.title;

  scrollToPanel(panel);
  article.element
    .querySelector(".post-title")
    .focus({ preventScroll: true });
};

/** Put the card list back. Returns the article that was open, or null. */
const closeArticle = function () {
  latestRequest += 1;
  setLoading(false);
  if (!openArticle) return null;

  const closed = openArticle;
  openArticle = null;
  closed.panel.post.hidden = true;
  closed.panel.post.replaceChildren();
  if (closed.panel.list) closed.panel.list.hidden = false;
  return closed;
};

/** Return to where the visitor was in the list, on the card they opened. */
const restoreListPosition = function (closed) {
  window.scrollTo(0, closed.panel.listScroll);
  const card = closed.panel.list.querySelector('a[href="' + closed.path + '"]');
  if (card) card.focus({ preventScroll: true });
};

// an article's own page arrives with the article already in its panel
articlePanels.forEach(function (panel) {
  if (panel.post.hidden) return;

  openArticle = { panel: panel, path: window.location.pathname };
  const element = panel.post.querySelector(".post");
  addCopyButtons(element);
  articles.set(openArticle.path, { title: document.title, element: element });
});

document.addEventListener("click", function (event) {
  // leave new-tab, new-window and download clicks to the browser
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }

  const link = event.target.closest("a[href]");
  if (!link || link.target || link.origin !== window.location.origin) return;

  if (panelForPath(link.pathname)) {
    event.preventDefault();
    showArticle(link.pathname, true);
  } else if (link.hasAttribute("data-list-back") && isHomepage) {
    event.preventDefault();
    // for the blog, the page they left, which may not be the one this article is on
    const isBlog = openArticle.panel === blogPanel;
    window.history.pushState(null, "", isBlog ? listHref(listPage) : "/#portfolio");
    route();
  }
});
