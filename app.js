// Connects the page to the rules. Reads the pasted sources, builds the
// rules-only brief as you type and writes it to the page as plain text.
// Nothing here stores anything, and nothing here makes a request: the one
// place that can is net.js, and only after Send is pressed in the AI section.
// This page never reads its own address, so nothing can be loaded from a link.
(function () {
  "use strict";

  var Extract = window.AccountBriefExtract;
  var Sample = window.AccountBriefSample;
  var Verify = window.AccountBriefVerify;
  var Brief = window.AccountBriefBrief;
  var Profile = window.AccountBriefProfile;
  var Report = window.AccountBriefReport;
  var Ai = window.AccountBriefAi;
  var Net = window.AccountBriefNet;

  var MD_NAME = Report.FILE_NAME;
  var PROFILE_NAME = Profile.FILE_NAME;
  var START_NAMES = ["Notes", "CRM row", "Company site", "Press release", "Source 5", "Source 6"];

  // Everything the page knows. All of it is gone on reload.
  // `sources` holds the text boxes as typed: { name, text }.
  var sources = [];
  var categories = Extract.defaultCategories();
  // Which sources are left out of an AI request, by position.
  var unticked = [];

  // The AI mode. `aiBrief` is the last brief a model wrote, already checked.
  var aiBrief = null;
  var aiStale = false;
  var view = "rules";
  var previewPlan = null;
  var active = null;
  var runToken = 0;

  // The API key. It lives in this one variable and in its own input, and
  // nowhere else. It is handed to Ai.buildRequest and to nothing else.
  var apiKey = "";

  function byId(id) {
    return document.getElementById(id);
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function empty(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function plural(count, one, many) {
    return count + " " + (count === 1 ? one : many);
  }

  function withCommas(count) {
    return String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function setStatus(id, text) {
    var status = byId(id);
    status.textContent = text;
    setTimeout(function () {
      if (status.textContent === text) status.textContent = "";
    }, 5000);
  }

  function showError(id, text) {
    var node = byId(id);
    node.textContent = text;
    node.hidden = false;
  }

  function hideError(id) {
    var node = byId(id);
    node.textContent = "";
    node.hidden = true;
  }

  // Fills a select with [value, words] pairs and picks one.
  function fillSelect(select, options, current) {
    empty(select);
    options.forEach(function (pair) {
      var option = make("option", "", pair[1]);
      option.value = pair[0];
      if (pair[0] === current) option.selected = true;
      select.appendChild(option);
    });
    select.value = current;
  }

  // A labelled control in the same shape the page uses everywhere.
  function field(labelText, control, id) {
    var box = make("div", "field");
    var label = make("label", "", labelText);
    label.setAttribute("for", id);
    control.id = id;
    box.appendChild(label);
    box.appendChild(control);
    return box;
  }

  // ---- What was typed ---------------------------------------------------

  // The account name and the offer, cleaned the same way for every use.
  function typed() {
    return {
      account: Extract.tidy(byId("account").value).slice(0, Extract.LIMITS.account),
      offer: { sell: Profile.cleanOfferText(byId("sell").value).trim(), buyers: Profile.cleanOfferText(byId("buyers").value).trim() },
    };
  }

  function blankSources() {
    return [
      { name: START_NAMES[0], text: "" },
      { name: START_NAMES[1], text: "" },
    ];
  }

  // The positions of the sources that hold text and are ticked for sending.
  function tickedPositions() {
    var out = [];
    sources.forEach(function (source, index) {
      if (source.text.trim() !== "" && unticked[index] !== true) out.push(index);
    });
    return out;
  }

  // ---- The source boxes -------------------------------------------------

  function countText(index) {
    var length = sources[index].text.length;
    var cap = Extract.LIMITS.sourceChars;
    if (length > cap) return withCommas(length) + " characters. Only the first " + withCommas(cap) + " are read.";
    return withCommas(length) + " of " + withCommas(cap) + " characters.";
  }

  function sourceBox(index) {
    var number = index + 1;
    var box = make("fieldset", "source");
    box.appendChild(make("legend", "", "Source " + number));

    var name = make("input");
    name.type = "text";
    name.maxLength = Extract.LIMITS.sourceName;
    name.autocomplete = "off";
    name.spellcheck = false;
    name.value = sources[index].name;
    name.addEventListener("input", function () {
      sources[index].name = name.value;
      sourcesChanged();
    });
    box.appendChild(field("Name of source " + number + ", such as Notes or Press release", name, "source-name-" + number));

    var text = make("textarea");
    text.rows = 6;
    text.spellcheck = false;
    text.autocomplete = "off";
    text.value = sources[index].text;
    var count = make("p", "help", "");
    count.id = "source-count-" + number;
    text.addEventListener("input", function () {
      sources[index].text = text.value;
      count.textContent = countText(index);
      count.className = sources[index].text.length > Extract.LIMITS.sourceChars ? "help warn" : "help";
      sourcesChanged();
    });
    box.appendChild(field("Text of source " + number, text, "source-text-" + number));
    count.textContent = countText(index);
    if (sources[index].text.length > Extract.LIMITS.sourceChars) count.className = "help warn";
    box.appendChild(count);

    var remove = make("button", "button button-small", "Remove source " + number);
    remove.type = "button";
    remove.id = "remove-source-" + number;
    remove.addEventListener("click", function () {
      if (sources.length === 1) sources = [{ name: START_NAMES[0], text: "" }];
      else sources.splice(index, 1);
      unticked.splice(index, 1);
      renderSources();
      sourcesChanged();
      setStatus("load-status", "Source removed.");
    });
    var actions = make("div", "actions");
    actions.appendChild(remove);
    box.appendChild(actions);
    return box;
  }

  function renderSources() {
    var holder = byId("sources");
    empty(holder);
    sources.forEach(function (source, index) {
      holder.appendChild(sourceBox(index));
    });
    byId("add-source").disabled = sources.length >= Extract.LIMITS.sources;
  }

  function sourcesChanged() {
    if (aiBrief !== null) aiStale = true;
    invalidatePreview();
    renderAiSources();
    renderBrief();
  }

  // ---- The brief --------------------------------------------------------

  function rulesBrief() {
    return Brief.fromRules(typed(), Extract.extract(sources, categories));
  }

  function shownBrief() {
    return view === "ai" && aiBrief !== null ? aiBrief : rulesBrief();
  }

  function itemNode(item) {
    var node = make("li", "item");
    if (item.label || item.text) {
      var head = make("p", "item-head");
      if (item.label) head.appendChild(make("span", "tag", item.label));
      if (item.text) head.appendChild(make("span", "item-text", item.text));
      node.appendChild(head);
    }
    if (item.quote) {
      var quote = make("p", "quote");
      quote.appendChild(make("span", "quote-text", Report.inQuotes(item.quote)));
      if (item.source) quote.appendChild(make("span", "quote-source", item.source));
      node.appendChild(quote);
    }
    if (item.reason) node.appendChild(make("p", "flag", item.reason));
    return node;
  }

  function listNode(items) {
    var list = make("ul", "items");
    items.forEach(function (item) {
      list.appendChild(itemNode(item));
    });
    return list;
  }

  function sectionNode(part, unverified) {
    var box = make("div", "brief-section");
    box.id = "section-" + part.id;
    box.appendChild(make("h3", "", part.title));
    if (part.needs) {
      box.appendChild(make("p", "needs", part.note));
      return box;
    }
    if (part.note !== "") box.appendChild(make("p", "help section-note", part.note));
    if (part.items.length === 0 && part.facts.length === 0) box.appendChild(make("p", "body none", "Nothing found."));
    if (part.items.length > 0) box.appendChild(listNode(part.items));
    part.facts.forEach(function (fact) {
      var line = make("p", "facts");
      line.appendChild(make("strong", "", fact.label + ": "));
      line.appendChild(
        make(
          "span",
          "",
          fact.values
            .map(function (value) {
              return value.text + " (" + value.source + ")";
            })
            .join("; ")
        )
      );
      box.appendChild(line);
    });
    if (unverified && unverified.items.length > 0) {
      var apart = make("div", "unverified");
      apart.id = "unverified";
      apart.appendChild(make("h4", "", unverified.title));
      apart.appendChild(make("p", "help", unverified.note));
      apart.appendChild(listNode(unverified.items));
      box.appendChild(apart);
    }
    return box;
  }

  function renderBrief() {
    var hasAi = aiBrief !== null;
    byId("view-field").hidden = !hasAi;
    if (hasAi) {
      byId("brief-view").value = view;
      byId("view-note").textContent = aiStale
        ? "You have edited the page since this AI brief was made. It was written from, and checked against, the sources as they were when you pressed Send."
        : "The AI brief was written from, and checked against, the sources you sent.";
    }
    var brief = shownBrief();
    byId("results-empty").hidden = !brief.empty;
    byId("results-body").hidden = brief.empty;
    if (brief.empty) {
      empty(byId("brief-sections"));
      empty(byId("brief-offer"));
      return;
    }
    byId("brief-account").textContent = brief.account === "" ? "Account brief" : brief.account;
    byId("brief-note").textContent = brief.note;
    byId("brief-sources").textContent =
      "From " +
      plural(brief.sources.length, "source", "sources") +
      ": " +
      brief.sources
        .map(function (source) {
          return source.name + " (" + withCommas(source.chars) + " characters)";
        })
        .join("; ") +
      ".";
    var long = [];
    if (brief.mode === "rules")
      sources.forEach(function (source, index) {
        if (source.text.length > Extract.LIMITS.sourceChars) long.push(index + 1);
      });
    byId("brief-cut").hidden = long.length === 0;
    byId("brief-cut").textContent =
      long.length === 0 ? "" : "Source " + long.join(", ") + " is over " + withCommas(Extract.LIMITS.sourceChars) + " characters. Only the first " + withCommas(Extract.LIMITS.sourceChars) + " were read.";

    var offer = byId("brief-offer");
    empty(offer);
    [
      ["What I sell: ", brief.offer.sell],
      ["Who I sell to: ", brief.offer.buyers],
    ].forEach(function (pair) {
      if (pair[1] === "") return;
      var line = make("p", "facts");
      line.appendChild(make("strong", "", pair[0]));
      line.appendChild(make("span", "", pair[1]));
      offer.appendChild(line);
    });

    var holder = byId("brief-sections");
    empty(holder);
    brief.sections.forEach(function (part) {
      holder.appendChild(sectionNode(part, part.id === "signals" ? brief.unverified : null));
    });
  }

  // ---- Copy, download, print --------------------------------------------

  // Shows text in a read-only box to copy by hand, for when the clipboard is not available.
  function showCopyBox(text, label) {
    byId("copy-box-label").textContent = label;
    var area = byId("copy-text");
    area.value = text;
    byId("copy-box").hidden = false;
    area.focus();
    area.select();
  }

  function copyText(text, doneMessage, boxLabel) {
    function done() {
      setStatus("copy-status", doneMessage);
    }
    function fallback() {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.className = "offscreen";
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (error) {}
      document.body.removeChild(area);
      if (ok) done();
      else showCopyBox(text, boxLabel);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }

  // The download is built in the browser and saved straight to the device,
  // always under one of the two fixed names above.
  function saveFile(text, type, fileName, doneMessage, statusId) {
    try {
      var blob = new Blob([text], { type: type });
      var url = URL.createObjectURL(blob);
      var link = make("a", "offscreen");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
      setStatus(statusId, doneMessage);
    } catch (error) {
      setStatus(statusId, "The download did not work in this browser.");
    }
  }

  // ---- The profile: the offer and the signal words -----------------------

  function showCategories() {
    byId("signal-words").value = Extract.categoriesText(categories);
    hideError("words-error");
  }

  // The profile file is built from the offer and the signal words alone.
  function saveProfile() {
    var offer = typed().offer;
    saveFile(Profile.toText({ sell: offer.sell, buyers: offer.buyers, signalWords: categories }), "application/json", PROFILE_NAME, "Profile saved. It holds your offer and signal words only.", "profile-status");
  }

  function clearProfileStatus() {
    byId("profile-status").textContent = "";
    hideError("profile-error");
  }

  function loadProfileText(text) {
    clearProfileStatus();
    var read = Profile.fromText(text, Extract.normalizeCategories);
    if (!read.ok) {
      showError("profile-error", read.message);
      return false;
    }
    byId("sell").value = read.profile.sell;
    byId("buyers").value = read.profile.buyers;
    categories = read.profile.signalWords;
    showCategories();
    offerChanged();
    setStatus("profile-status", "Profile loaded.");
    return true;
  }

  function offerChanged() {
    if (aiBrief !== null) aiStale = true;
    invalidatePreview();
    updatePlanNote();
    renderBrief();
  }

  // ---- AI mode ----------------------------------------------------------

  function renderAiSources() {
    var holder = byId("ai-sources");
    empty(holder);
    var any = false;
    sources.forEach(function (source, index) {
      if (source.text.trim() === "") return;
      any = true;
      var id = "ai-source-" + (index + 1);
      var label = make("label", "check");
      label.setAttribute("for", id);
      var box = make("input");
      box.type = "checkbox";
      box.id = id;
      box.checked = unticked[index] !== true;
      box.addEventListener("change", function () {
        unticked[index] = !box.checked;
        invalidatePreview();
        updatePlanNote();
      });
      var name = Extract.tidy(source.name).slice(0, Extract.LIMITS.sourceName);
      label.appendChild(box);
      label.appendChild(make("span", "", (name === "" ? "Source " + (index + 1) : name) + " (" + withCommas(Math.min(source.text.length, Extract.LIMITS.sourceChars)) + " characters)"));
      holder.appendChild(label);
    });
    if (!any) holder.appendChild(make("p", "help", "No source has text in it yet."));
    updatePlanNote();
  }

  function updatePlanNote() {
    var fields = Ai.sourceFields(Extract.cleanSources(sources), tickedPositions());
    var chars = fields.reduce(function (sum, item) {
      return sum + item.text.length;
    }, 0);
    var offer = typed().offer;
    byId("ai-plan").textContent =
      fields.length === 0
        ? "No source with text is ticked, so nothing would be sent."
        : plural(fields.length, "source", "sources") +
          " ticked, " +
          withCommas(chars) +
          " characters" +
          (offer.sell !== "" || offer.buyers !== "" ? ", plus your offer text" : "") +
          ". Nothing is sent until you preview and press Send.";
  }

  // Everything one run would send, worked out before anything is sent.
  function buildPlan() {
    var provider = byId("provider").value;
    if (!Object.prototype.hasOwnProperty.call(Ai.PROVIDERS, provider)) return { ok: false, message: "Pick a provider." };
    var model = Ai.cleanModel(byId("model").value);
    if (model === null) return { ok: false, message: "That model id does not look right. Use letters, digits, dots and dashes." };
    var fields = Ai.sourceFields(Extract.cleanSources(sources), tickedPositions());
    if (fields.length === 0) return { ok: false, message: "Tick at least one source that has text in it." };
    var now = typed();
    return {
      ok: true,
      provider: provider,
      model: model,
      input: { account: now.account, sell: now.offer.sell, buyers: now.offer.buyers },
      context: now,
      fields: fields,
      jobs: [{}],
    };
  }

  function invalidatePreview() {
    if (active) return;
    previewPlan = null;
    byId("ai-preview-box").hidden = true;
    byId("ai-preview-body").value = "";
  }

  function showPreview() {
    hideError("ai-error");
    var plan = buildPlan();
    if (!plan.ok) {
      invalidatePreview();
      showError("ai-error", plan.message);
      return;
    }
    previewPlan = plan;
    var host = Net.ENDPOINTS[plan.provider].split("/")[2];
    byId("ai-preview-count").textContent = "This will send 1 request to " + host + ". Nothing has been sent yet.";
    byId("ai-preview-what").textContent =
      "It holds the account name, your offer text and " +
      plural(plan.fields.length, "source", "sources") +
      ": " +
      plan.fields
        .map(function (item) {
          return item.name;
        })
        .join("; ") +
      ". Your key travels only in a request header to " +
      Ai.PROVIDERS[plan.provider].label +
      " and is not shown anywhere on this page.";
    byId("ai-preview-body").value = Ai.buildBody(plan.provider, plan.model, plan.input, plan.fields);
    byId("ai-preview-box").hidden = false;
  }

  function setRunning(running) {
    byId("ai-send").disabled = running;
    byId("ai-preview").disabled = running;
    byId("ai-stop").disabled = !running;
  }

  function sendPlan() {
    if (active || previewPlan === null) return;
    var plan = previewPlan;
    hideError("ai-error");
    // Checks the key and the request before anything is sent.
    var check = Ai.buildRequest(plan.provider, plan.model, apiKey, plan.input, plan.fields);
    if (!check.ok) {
      showError("ai-error", check.message);
      return;
    }
    var token = ++runToken;
    var message = "";
    var problem = "";
    setRunning(true);
    byId("ai-progress").textContent = "Sending 1 request. Waiting for the reply.";
    active = Net.run({
      provider: plan.provider,
      jobs: plan.jobs,
      build: function () {
        return Ai.buildRequest(plan.provider, plan.model, apiKey, plan.input, plan.fields);
      },
      onResult: function (job, outcome) {
        if (token !== runToken) return;
        if (outcome.kind !== "reply") {
          message = Ai.outcomeMessage(outcome.kind);
          return;
        }
        var reply = Ai.readReply(plan.provider, outcome.status, outcome.text);
        if (!reply.ok) {
          problem = reply.message;
          return;
        }
        // Every quote is checked against the sources that were sent.
        aiBrief = Brief.fromAi(plan.context, reply.result, plan.fields, Verify);
        aiStale = false;
        view = "ai";
        var failed = aiBrief.checked.failed;
        message =
          "Finished. The AI brief is shown under \"The brief\". " +
          plural(aiBrief.checked.passed, "quote was", "quotes were") +
          " found in your sources" +
          (failed > 0 ? ", and " + failed + " " + (failed === 1 ? "was" : "were") + " not found and " + (failed === 1 ? "is" : "are") + " shown apart." : ".");
      },
    });
    active.done.then(function () {
      if (token !== runToken) return;
      active = null;
      setRunning(false);
      invalidatePreview();
      byId("ai-progress").textContent = problem !== "" ? "No AI brief was made." : message;
      if (problem !== "") showError("ai-error", problem);
      renderBrief();
    });
  }

  function resetAi() {
    runToken++;
    if (active) active.stop();
    active = null;
    aiBrief = null;
    aiStale = false;
    view = "rules";
    unticked = [];
    invalidatePreview();
    byId("ai-progress").textContent = "";
    hideError("ai-error");
    setRunning(false);
  }

  function renderProviders() {
    var names = Object.keys(Ai.PROVIDERS);
    fillSelect(
      byId("provider"),
      names.map(function (name) {
        return [name, Ai.PROVIDERS[name].label];
      }),
      names[0]
    );
    setProvider();
  }

  function setProvider() {
    var provider = Ai.PROVIDERS[byId("provider").value];
    byId("model").value = provider.defaultModel;
    var list = byId("model-list");
    empty(list);
    provider.models.forEach(function (name) {
      var option = make("option");
      option.value = name;
      list.appendChild(option);
    });
    byId("key-help").textContent = "Sent only to " + provider.label + ", in a request header. Never stored. " + provider.keyHint + ".";
  }

  function forgetKey() {
    apiKey = "";
    byId("api-key").value = "";
    byId("key-status").textContent = "No key held.";
  }

  // ---- Wiring -----------------------------------------------------------

  function clearAll() {
    resetAi();
    forgetKey();
    sources = blankSources();
    categories = Extract.defaultCategories();
    byId("account").value = "";
    byId("sell").value = "";
    byId("buyers").value = "";
    byId("profile-file").value = "";
    byId("copy-box").hidden = true;
    byId("copy-text").value = "";
    clearProfileStatus();
    showCategories();
    renderSources();
    renderAiSources();
    renderBrief();
  }

  function loadExample() {
    resetAi();
    sources = Sample.SOURCES.map(function (source) {
      return { name: source.name, text: source.text };
    });
    byId("account").value = Sample.ACCOUNT;
    byId("sell").value = Sample.OFFER.sell;
    byId("buyers").value = Sample.OFFER.buyers;
    renderSources();
    renderAiSources();
    renderBrief();
    setStatus("load-status", "Example loaded. The company, the people and every number in it are made up.");
  }

  sources = blankSources();
  renderProviders();
  showCategories();
  renderSources();
  renderAiSources();
  renderBrief();

  byId("add-source").addEventListener("click", function () {
    if (sources.length >= Extract.LIMITS.sources) return;
    sources.push({ name: START_NAMES[sources.length], text: "" });
    renderSources();
    byId("source-name-" + sources.length).focus();
  });

  byId("load-example").addEventListener("click", loadExample);
  byId("clear").addEventListener("click", function () {
    clearAll();
    setStatus("load-status", "Everything cleared, the key included.");
  });

  byId("account").addEventListener("input", offerChanged);
  byId("sell").addEventListener("input", offerChanged);
  byId("buyers").addEventListener("input", offerChanged);

  byId("signal-words").addEventListener("input", function () {
    var read = Extract.parseCategories(byId("signal-words").value);
    if (!read.ok) {
      showError("words-error", read.message + " The brief still uses the last list that worked.");
      return;
    }
    hideError("words-error");
    categories = read.categories;
    renderBrief();
  });

  byId("reset-words").addEventListener("click", function () {
    categories = Extract.defaultCategories();
    showCategories();
    renderBrief();
  });

  byId("save-profile").addEventListener("click", saveProfile);

  byId("profile-file").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    if (!file) return;
    event.target.value = "";
    if (file.size > Profile.MAX_BYTES) {
      // An oversized file is refused before it is read.
      clearProfileStatus();
      showError("profile-error", Profile.TOO_BIG);
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      loadProfileText(String(reader.result));
    };
    reader.onerror = function () {
      clearProfileStatus();
      showError("profile-error", "That file could not be read.");
    };
    reader.readAsText(file);
  });

  byId("brief-view").addEventListener("change", function () {
    view = byId("brief-view").value === "ai" ? "ai" : "rules";
    renderBrief();
  });

  byId("copy-md").addEventListener("click", function () {
    copyText(Report.buildMarkdown(shownBrief()), "Brief copied as Markdown.", "Copy this text");
  });

  byId("download-md").addEventListener("click", function () {
    saveFile(Report.buildMarkdown(shownBrief()), "text/markdown;charset=utf-8", MD_NAME, "Brief downloaded.", "copy-status");
  });

  byId("print").addEventListener("click", function () {
    window.print();
  });

  byId("provider").addEventListener("change", function () {
    setProvider();
    invalidatePreview();
  });

  byId("model").addEventListener("input", invalidatePreview);

  byId("api-key").addEventListener("input", function () {
    apiKey = byId("api-key").value;
    byId("key-status").textContent = apiKey === "" ? "No key held." : "A key is held in this page's memory until you reload or press Forget key.";
  });

  byId("forget-key").addEventListener("click", function () {
    forgetKey();
    if (apiKey === "") byId("key-status").textContent = "No key held.";
  });

  byId("ai-preview").addEventListener("click", showPreview);
  byId("ai-send").addEventListener("click", sendPlan);
  byId("ai-stop").addEventListener("click", function () {
    if (active) active.stop();
  });
})();
