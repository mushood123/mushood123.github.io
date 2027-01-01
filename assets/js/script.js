"use strict";

// The header sits on the cobalt hero until the hero has scrolled past it.
const header = document.querySelector("[data-header]");
const hero = document.querySelector("[data-hero]");

if (hero && window.IntersectionObserver) {
  new IntersectionObserver(
    function (entries) {
      header.toggleAttribute("data-over", entries[0].isIntersecting);
    },
    // 1px more than the header: two edges that only touch count as intersecting
    { rootMargin: "-" + (header.offsetHeight + 1) + "px 0px 0px 0px" },
  ).observe(hero);
}

// Below 1024px the navigation is a full-screen panel, and below 768px so is the
// chat. Everything behind an open one is inert, so focus can't go where it covers.
const menuToggle = document.querySelector("[data-menu-toggle]");
const siteNav = document.getElementById("siteNav");
const chatFab = document.getElementById("chatFab");
const chatContainer = document.getElementById("chatContainer");
const behindPanels = document.querySelectorAll("main, footer");
const phone = window.matchMedia("(max-width: 767px)");

const isMenuOpen = function () {
  return menuToggle.getAttribute("aria-expanded") === "true";
};

const isChatOpen = function () {
  return chatFab.getAttribute("aria-expanded") === "true";
};

const updateInert = function () {
  const isCovered = isMenuOpen() || (isChatOpen() && phone.matches);
  behindPanels.forEach(function (element) {
    element.inert = isCovered;
  });
};

const setMenuOpen = function (isOpen) {
  menuToggle.setAttribute("aria-expanded", String(isOpen));
  document.documentElement.classList.toggle("menu-open", isOpen);
  updateInert();
};

const setChatOpen = function (isOpen) {
  chatFab.setAttribute("aria-expanded", String(isOpen));
  chatContainer.classList.toggle("active", isOpen);
  document.documentElement.classList.toggle("chat-open", isOpen);
  updateInert();
};

menuToggle.addEventListener("click", function () {
  const isOpen = !isMenuOpen();
  setChatOpen(false);
  setMenuOpen(isOpen);
  // the links come before the button in the page, so Tab alone would miss them
  if (isOpen) siteNav.querySelector("a").focus();
});

// links to a section of this same page don't load a new one, so close by hand
header.addEventListener("click", function (event) {
  if (!event.target.closest("a")) return;
  setMenuOpen(false);
  setChatOpen(false);
});

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && isMenuOpen()) {
    setMenuOpen(false);
    menuToggle.focus();
  }
});

window.matchMedia("(min-width: 1024px)").addEventListener("change", function () {
  setMenuOpen(false);
});

phone.addEventListener("change", updateInert);

// project filters
const filterButtons = document.querySelectorAll("[data-filter-btn]");
const filterItems = document.querySelectorAll("[data-filter-item]");
const filterStatus = document.querySelector("[data-filter-status]");

filterButtons.forEach(function (button) {
  button.addEventListener("click", function () {
    const category = button.dataset.filterBtn;
    let shown = 0;

    filterItems.forEach(function (item) {
      item.hidden = category !== "" && item.dataset.filterItem !== category;
      if (!item.hidden) shown += 1;
    });

    filterButtons.forEach(function (other) {
      other.setAttribute("aria-pressed", String(other === button));
    });

    filterStatus.textContent = shown + (shown === 1 ? " project" : " projects");
  });
});

if (document.querySelector("[data-form]")) {
  // contact form variables
  const form = document.querySelector("[data-form]");
  const formInputs = document.querySelectorAll("[data-form-input]");
  const formBtn = document.querySelector("[data-form-btn]");
  const formBtnLabel = document.querySelector("[data-form-btn-label]");
  const formStatus = document.querySelector("[data-form-status]");

  const CONTACT_EMAIL = "khawaja.muhammad.mushood@gmail.com";

  // The browser's own message, shown under the field and tied to it, so it stays
  // readable and a screen reader repeats it. `required` accepts "   ", so text
  // that is only spaces is flagged here.
  const checkField = function (input) {
    const isBlank = input.value !== "" && input.value.trim() === "";
    input.setCustomValidity(isBlank ? "This field can't be blank." : "");
    const message = input.validationMessage;
    document.getElementById(input.id + "-error").textContent = message;
    input.setAttribute("aria-invalid", String(message !== ""));
    return message === "";
  };

  // without scripts the browser still checks the fields itself
  form.noValidate = true;

  formInputs.forEach(function (input) {
    input.addEventListener("change", function () {
      checkField(input);
    });
    // an error clears as soon as it is fixed, but none appears mid-word
    input.addEventListener("input", function () {
      if (input.getAttribute("aria-invalid") === "true") checkField(input);
    });
  });

  // aria-disabled, not disabled: a disabled button drops the focus it holds
  let isFormSending = false;

  const setFormSending = function (sending) {
    isFormSending = sending;
    formBtn.setAttribute("aria-disabled", String(sending));
    formBtnLabel.textContent = sending ? "Sending" : "Send message";
  };

  const setFormStatus = function (message, state) {
    formStatus.textContent = message;
    formStatus.classList.remove("is-success", "is-error");
    if (state) {
      formStatus.classList.add(state);
    }
  };

  // submit over fetch so the page never navigates away from the answer
  form.addEventListener("submit", async function (event) {
    event.preventDefault();

    // one request at a time (Enter in a field can still submit mid-send)
    if (isFormSending) return;

    const invalid = Array.from(formInputs).filter(function (input) {
      return !checkField(input);
    });
    if (invalid.length > 0) {
      invalid[0].focus();
      return;
    }

    // send the text the visitor meant, without stray leading/trailing spaces
    const formData = new FormData(form);
    for (let i = 0; i < formInputs.length; i++) {
      formData.set(formInputs[i].name, formInputs[i].value.trim());
    }

    setFormSending(true);
    setFormStatus("");

    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: formData,
      });

      if (!response.ok) {
        throw new Error("Form endpoint returned " + response.status);
      }

      form.reset();
      setFormStatus(
        "Message sent. I'll reply within a couple of days.",
        "is-success",
      );
    } catch (error) {
      console.error("Contact form error:", error);
      setFormStatus(
        "Couldn't send that. Email me at " + CONTACT_EMAIL + " instead.",
        "is-error",
      );
    } finally {
      setFormSending(false);
    }
  });
}

// chat variables
const chatCloseBtn = document.getElementById("chatCloseBtn");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");
const chatMessages = document.getElementById("chatMessages");
const chatSendBtn = document.getElementById("chatSendBtn");
const chatSuggestions = document.getElementById("chatSuggestions");

const CHAT_API_URL = "https://portfolio-be-qwif.onrender.com/chat";

const openChat = function () {
  setMenuOpen(false);
  setChatOpen(true);
  // preventScroll: the panel is fixed
  chatInput.focus({ preventScroll: true });
};

// Focus returns to the button, unless the visitor has moved on to the page: then
// closing must not pull them out of the field they are in.
const closeChat = function () {
  const active = document.activeElement;
  const isFocusInChat =
    chatContainer.contains(active) || active === document.body;
  setChatOpen(false);
  if (isFocusInChat) chatFab.focus();
};

chatFab.addEventListener("click", function () {
  if (isChatOpen()) {
    closeChat();
  } else {
    openChat();
  }
});
chatCloseBtn.addEventListener("click", closeChat);

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && isChatOpen()) closeChat();
});

// add message to chat
// textContent, not innerHTML: this renders both the visitor's own input and
// whatever the API returns, so markup in either would otherwise execute.
function addMessage(content, isUser = false) {
  const messageDiv = document.createElement("div");
  messageDiv.className = `chat-message ${isUser ? "user" : "bot"}`;

  // on screen, colour and side say who is speaking
  const speaker = document.createElement("span");
  speaker.className = "visually-hidden";
  speaker.textContent = isUser ? "You: " : "Assistant: ";

  const paragraph = document.createElement("p");
  paragraph.append(speaker, content);
  messageDiv.appendChild(paragraph);

  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// add typing indicator
function addTypingIndicator() {
  const typingDiv = document.createElement("div");
  typingDiv.className = "chat-message bot typing";
  typingDiv.id = "typingIndicator";

  // #chatMessages is a live region, so this text is what a screen reader
  // announces while the reply is pending; the dots are decoration
  const typingLabel = document.createElement("p");
  typingLabel.className = "visually-hidden";
  typingLabel.textContent = "Assistant is typing";
  typingDiv.appendChild(typingLabel);

  for (let i = 0; i < 3; i++) {
    const dot = document.createElement("span");
    dot.setAttribute("aria-hidden", "true");
    typingDiv.appendChild(dot);
  }

  chatMessages.appendChild(typingDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// remove typing indicator
function removeTypingIndicator() {
  const typingIndicator = document.getElementById("typingIndicator");
  if (typingIndicator) {
    typingIndicator.remove();
  }
}

// send message to API
async function sendMessage(message) {
  try {
    const response = await fetch(CHAT_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message: message }),
    });

    if (!response.ok) {
      throw new Error("Failed to get response");
    }

    const data = await response.json();
    // a 200 can still carry nothing usable (empty, null, a number, an object);
    // only real text is shown, anything else takes the same fallback as a failure
    if (
      !data ||
      typeof data.response !== "string" ||
      data.response.trim() === ""
    ) {
      throw new Error("Chat API returned no reply text");
    }
    return data.response;
  } catch (error) {
    console.error("Chat API error:", error);
    return "Sorry, I'm having trouble connecting right now. Please try again later or reach out via email!";
  }
}

const submitChatMessage = function (message) {
  chatInput.value = message;
  chatForm.requestSubmit();
};

if (chatSuggestions) {
  const suggestions = chatSuggestions.querySelectorAll("[data-chat-suggestion]");
  for (let i = 0; i < suggestions.length; i++) {
    suggestions[i].addEventListener("click", function () {
      submitChatMessage(this.textContent.trim());
    });
  }
}

// True while a reply is pending. The input is readonly and the send button
// aria-disabled during that time, not disabled: a disabled control can't hold
// focus, so focus would fall back to <body> and a screen reader would go quiet.
// Both stay clickable/submittable, so the submit handler checks this flag.
let isChatPending = false;

const setChatPending = function (pending) {
  isChatPending = pending;
  chatInput.readOnly = pending;
  chatSendBtn.setAttribute("aria-disabled", String(pending));
};

// handle form submit
chatForm.addEventListener("submit", async function (e) {
  e.preventDefault();

  if (isChatPending) return;

  const message = chatInput.value.trim();
  if (!message) return;

  // the openers have done their job once a real question is asked
  if (chatSuggestions) {
    chatSuggestions.remove();
  }

  // block sending while processing, but keep focus inside the form. A clicked
  // suggestion was just removed, which also leaves focus on <body>.
  setChatPending(true);
  chatInput.focus();

  // add user message
  addMessage(message, true);
  chatInput.value = "";

  // show typing indicator
  addTypingIndicator();

  // send to API and get response
  const response = await sendMessage(message);

  // remove typing indicator and add bot response
  removeTypingIndicator();
  addMessage(response);

  // re-enable input
  setChatPending(false);

  // Hand focus back to the input only if it is still in the chat (or nowhere,
  // on <body>) and the panel is open. A visitor who moved on while waiting, to
  // the contact form or the nav, keeps their place and their typing; the reply
  // is announced through the live region either way.
  const active = document.activeElement;
  if (
    isChatOpen() &&
    (chatContainer.contains(active) || active === document.body)
  ) {
    chatInput.focus();
  } else {
    // WebKit keeps the text caret parked beside the readonly input while focus
    // is on a button, and typing lands in the input once it turns editable
    // again. Drop that caret, but not a highlight the visitor made elsewhere.
    const selection = window.getSelection();
    if (
      selection.isCollapsed &&
      selection.anchorNode &&
      chatForm.contains(selection.anchorNode)
    ) {
      selection.removeAllRanges();
    }
  }
});
