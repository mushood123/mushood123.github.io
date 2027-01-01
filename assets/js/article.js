"use strict";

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

addCopyButtons(document);
