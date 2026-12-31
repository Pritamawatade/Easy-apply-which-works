/* Quick Job Apply Autofill — content script.
 * Universal filler: works on plain DOM, Shadow DOM (incl. nested),
 * Angular/React/Vue SPAs (SmartRecruiters oneclick-ui, Workday,
 * Greenhouse, Lever, etc.), iframes (via all_frames) and custom elements.
 */
(() => {
  if (window.__qja_loaded && window.__qja_fill) return;
  window.__qja_loaded = true;

  // ---- Field definitions: key -> keywords to match ----
  // Order matters: more specific first (first-name before generic name).
  const FIELDS = [
    { key: "firstName", keys: ["first name", "firstname", "first-name", "given name", "givenname", "fname", "forename", "vorname"] },
    { key: "lastName", keys: ["last name", "lastname", "last-name", "family name", "familyname", "surname", "lname", "nachname"] },
    { key: "fullName", keys: ["full name", "fullname", "full-name", "your name", "applicant name", "candidate name", "name and surname"] },
    { key: "email", keys: ["email", "e-mail", "mail id", "email id", "email address", "e mail"] },
    { key: "phone", keys: ["phone", "mobile", "cell", "tel", "telephone", "contact number", "phone number", "mobile number", "telefon", "handy"] },
    { key: "street", keys: ["street", "address line 1", "address1", "address line1", "address 1"] },
    { key: "address", keys: ["address", "street address", "mailing address", "permanent address", "current address", "location address", "address line", "place of residence", "residence"] },
    { key: "city", keys: ["current location", "present location", "city", "town", "suburb", "ort", "stadt"] },
    { key: "state", keys: ["state", "province", "region"] },
    { key: "zip", keys: ["zip", "postal", "postcode", "post code", "zip code", "pin code", "pincode", "plz"] },
    { key: "country", keys: ["country", "nationality", "citizenship", "land"] },
    { key: "dob", keys: ["date of birth", "dob", "birth date", "birthday", "birthdate"] },
    { key: "gender", keys: ["gender", "sex"] },
    { key: "jobTitle", keys: ["job title", "current title", "designation", "position title", "role title", "title/position"] },
    { key: "company", keys: ["current company", "current employer", "employer", "organization", "organisation", "company name", "present employer"] },
    { key: "experience", keys: ["experience", "years of experience", "total experience", "work experience", "yrs of exp"] },
    { key: "currentCTC", keys: ["current ctc", "current salary", "present ctc", "current compensation", "current pay", "current package", "present salary", "last drawn salary", "current cost to company", "ctc"] },
    { key: "expectedCTC", keys: ["expected ctc", "expected salary", "desired salary", "salary expectation", "expected compensation", "expected cost to company", "desired compensation", "expected package", "expected pay", "salary requirements"] },
    { key: "noticePeriod", keys: ["notice period", "notice", "joining", "availability", "how soon", "when can you start", "when can you join", "time to join"] },
    { key: "authorization", keys: ["work authorization", "authorization to work", "authorized to work", "legally authorized", "right to work", "work permit", "visa status", "visa type", "visa sponsorship", "require sponsorship", "need sponsorship", "sponsorship required", "work authorization status"] },
    { key: "linkedin", keys: ["linkedin", "linked-in"] },
    { key: "github", keys: ["github", "git hub"] },
    { key: "portfolio", keys: ["portfolio"] },
    { key: "website", keys: ["website", "personal site", "blog url", "web site", "homepage", "url"] },
    { key: "skills", keys: ["skills", "key skills", "technical skills", "core skills", "skill set", "skillset", "competencies", "competency", "areas of expertise", "expertise", "technologies", "tech stack", "primary skills", "skill"] },
    { key: "summary", keys: ["summary", "about you", "about me", "profile summary", "bio", "tell us about yourself", "brief intro", "message to hiring", "message to the hiring", "cover message"] },
    { key: "coverLetter", keys: ["cover letter", "coverletter", "why should we hire", "why do you want", "motivation", "additional information"] },
  ];

  // Generic fallbacks checked LAST so they don't steal specific fields.
  const FALLBACKS = [
    { key: "firstName", keys: ["fname"] },
    { key: "phone", keys: ["contact"] },
    { key: "address", keys: ["addr"] },
  ];

  // Native autocomplete attribute -> profile key (HTML spec values)
  const AUTOCOMPLETE_MAP = {
    "given-name": "firstName", "fname": "firstName",
    "family-name": "lastName", "lname": "lastName",
    "name": "fullName", "honorific-prefix": "fullName",
    "email": "email",
    "tel": "phone", "tel-national": "phone", "tel-country-code": "phone",
    "street-address": "address", "address-line1": "street", "address-line2": "address",
    "address-level2": "city", "address-level1": "state",
    "postal-code": "zip", "country-name": "country", "country": "country",
    "bday": "dob", "sex": "gender",
    "organization-title": "jobTitle", "organization": "company",
    "url": "website", "photo": null,
  };

  function norm(s) {
    return (s || "")
      .toString()
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
      .replace(/([a-zA-Z])([0-9])/g, "$1 $2")
      // split camelCase: firstName -> first Name
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/[^a-z0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  const controlSelector = [
    "input:not([type=hidden])", "textarea", "select", "[contenteditable]",
    "[role=textbox]", "[role=combobox]", "[role=spinbutton]", "[role=searchbox]",
    "[role=listbox]", "[aria-haspopup=listbox]", "[role=radiogroup]", "fieldset:has(input[type=radio])"
  ].join(", ");

  // ---- Deep DOM traversal (pierces nested Shadow DOM) ----
  function deepCollectFillable(root, out, depth, seen) {
    if (!root || depth > 20) return out;
    out = out || [];
    seen = seen || new Set();
    let els = [];
    try {
      if (root.querySelectorAll) {
        els = root.querySelectorAll(controlSelector);
      }
    } catch (e) { /* ignore */ }
    for (const el of els) {
      if (!seen.has(el)) { seen.add(el); out.push(el); }
    }
    // Walk every descendant's shadowRoot (covers custom elements like
    // SmartRecruiters' SPL-INPUT, SPL-DROPZONE wrappers, etc.)
    try {
      const all = root.querySelectorAll ? root.querySelectorAll("*") : [];
      for (const node of all) {
        if (node.shadowRoot && !seen.has(node.shadowRoot)) {
          seen.add(node.shadowRoot);
          deepCollectFillable(node.shadowRoot, out, depth + 1, seen);
        }
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  function getRootHostChain(el) {
    // Walk up through shadow hosts to collect context (labels often live
    // outside the inner shadow root, e.g. <slot> light DOM).
    const chain = [];
    let node = el;
    let guard = 0;
    while (node && guard++ < 8) {
      const root = node.getRootNode && node.getRootNode();
      if (root && root instanceof ShadowRoot) {
        if (root.host) {
          chain.push(root.host);
          node = root.host;
          continue;
        }
      }
      break;
    }
    return chain;
  }

  function textOf(node) {
    try {
      const t = node.innerText || node.textContent || "";
      return t.slice(0, 200);
    } catch (e) { return ""; }
  }

  const fieldHints = ["placeholder", "aria-placeholder", "title", "data-label", "data-placeholder",
    "data-automation-id", "data-testid", "data-test", "data-qa", "data-field", "data-name",
    "formcontrolname", "ng-model", "name", "id", "class"];

  function signalsFor(el) {
    const labels = [], hints = [], context = [];
    const add = (list, value) => {
      const normalized = norm(value);
      if (normalized) list.push(normalized);
    };
    for (const node of [el, ...getRootHostChain(el)]) {
      const root = node.getRootNode();
      for (const label of node.labels || []) add(labels, textOf(label));
      if (node.id && !node.labels) {
        add(labels, textOf(root.querySelector(`label[for="${CSS.escape(node.id)}"]`)));
      }
      if (!node.labels?.length) add(labels, textOf(node.closest("label")));
      add(labels, node.getAttribute("aria-label"));
      add(labels, node.getAttribute("label"));
      const ids = node.getAttribute("aria-labelledby")?.split(/\s+/) || [];
      add(labels, ids.map(id => textOf(root.getElementById(id) || document.getElementById(id))).join(" "));
      for (const attr of fieldHints) add(hints, node.getAttribute(attr));
      if (node.localName.includes("-")) add(hints, node.localName);
      add(hints, node.assignedSlot?.name);
      add(context, node.getAttribute("aria-description"));
      for (const id of node.getAttribute("aria-describedby")?.split(/\s+/) || []) {
        add(context, textOf(root.getElementById(id)));
      }

      if (node.matches("fieldset")) add(labels, textOf(node.querySelector("legend")));
      const question = node.closest(".application-question");
      if (question) {
        add(labels, textOf(question.querySelector(".application-label")));
        continue;
      }
      // Stay inside a single field. Never borrow text from a neighboring control.
      let child = node.assignedSlot || node;
      for (let depth = 0; depth < 5; depth++) {
        const parent = child.parentElement;
        if (!parent || parent.matches("body, html, main")) break;
        const others = [...parent.querySelectorAll(controlSelector)].some(other =>
          other !== node && !other.contains(node) && !node.contains(other));
        if (others || parent.matches("form")) {
          const prev = child.previousElementSibling;
          if (prev && !prev.matches(controlSelector) && !prev.querySelector(controlSelector)
            && (!prev.htmlFor || prev.htmlFor === node.id)) {
            const target = prev.matches("label, [class*=label i], [class*=question i]") ? labels : context;
            add(target, textOf(prev));
          }
          break;
        }
        for (const sibling of parent.childNodes) {
          if (sibling === child || sibling.nodeType === 8) continue;
          if (sibling.matches?.("script, style, option, [role=option], [hidden], [aria-hidden=true]")) continue;
          if (sibling.htmlFor && sibling.htmlFor !== node.id) continue;
          const target = sibling.matches?.("label, legend, [class*=label i], [class*=question i], [slot=label]") ? labels : context;
          add(target, textOf(sibling));
        }
        child = parent;
      }
    }
    return { labels, hints, context };
  }

  const definitions = [...FIELDS, ...FALLBACKS].map(({ key, keys }) => ({
    key, keys: keys.map(norm)
  }));

  function matchField(el, signals) {
    const { labels, hints, context } = signals;
    const ac = (el.getAttribute("autocomplete") || "").toLowerCase().split(/\s+/);
    const native = ac.map(token => AUTOCOMPLETE_MAP[token]).find(Boolean);
    const type = el.type;
    if (type === "email") return "email";
    const phoneInput = type === "tel" && !/ctc|salary|notice|compensation|experience/.test(
      [...labels, ...hints, ...context].join(" ")
    );
    if (phoneInput) return "phone";
    for (const group of [labels, hints, context]) {
      const text = group.join(" ");
      const special = matchJobQuestion(text);
      if (special !== undefined) return special;
      if (group === hints && native) return native;

      let best = null, length = 0;
      for (const signal of group) {
        const words = ` ${signal} `;
        for (const def of definitions) {
          for (const key of def.keys) {
            if (key.length > length && (words.includes(` ${key} `) || words.includes(` ${key.replace(/ /g, "")} `))) {
              best = def.key;
              length = key.length;
            }
          }
        }
      }
      if (best) return best;
      if (group.some(signal => /^(?:your |applicant |candidate )?name$/.test(signal))) return "fullName";
    }
    return null;
  }

  function matchJobQuestion(text) {
    const pay = /\b(ctc|salary|compensation|remuneration|pay|package|cost to company)\b/.test(text)
      || /(?:current|expected|present|desired|last|target|exp|curr)ctc|ctc(?:expected|current|exp|curr)/.test(text);
    if (pay) {
      if (/\b(?:breakdown|negotiable|proof|payslip|increase|hike|percentage)\b/.test(text)) return null;
      if (/expect|desired|target|preferred|requirement|\bexp\b|expctc|ctcexp/.test(text)) return "expectedCTC";
      if (/\b(current|present|last|existing|curr|actual)\b|curr(?:ent)?ctc/.test(text)) return "currentCTC";
      if (/\bctc\b/.test(text)) return "currentCTC";
    }
    if (/notice\s*period|\bnotice\b|\bjoining\b|how soon .*join|when can you (?:start|join)/.test(text)) {
      if (/\b(date|serving|negotiable|buyout)\b/.test(text)) return null;
      return "noticePeriod";
    }
    return undefined;
  }

  function fire(el, type, Ctor, init) {
    try {
      const Evt = Ctor || Event;
      el.dispatchEvent(new Evt(type, Object.assign({ bubbles: true, cancelable: true, composed: true }, init || {})));
    } catch (e) {
      try { el.dispatchEvent(new Event(type, { bubbles: true })); } catch (e2) { /* ignore */ }
    }
  }

  function noticeDays(value) {
    const text = String(value).trim().toLowerCase();
    if (/^(?:immediate(?:ly)?(?: joiner| joining)?|no notice(?: period)?|available immediately|asap)$/.test(text)) return 0;
    const match = text.match(/^(\d+)\s*(days?|d|weeks?|wks?|months?|mos?)?(?:\s+notice(?: period)?)?$/);
    if (!match) return null;
    const unit = match[2] || "days";
    return Number(match[1]) * (unit.startsWith("w") ? 7 : unit.startsWith("m") ? 30 : 1);
  }

  function numericValue(value, key, signals) {
    const text = String(value).trim();
    const units = [...signals.labels, ...signals.hints, ...signals.context].join(" ");
    if (key === "noticePeriod") {
      const days = noticeDays(text);
      if (days === null) return "";
      const divisor = /\bmonths?\b/.test(units) ? 30 : /\bweeks?\b/.test(units) ? 7 : 1;
      return String(days / divisor);
    }
    if (key === "currentCTC" || key === "expectedCTC") {
      const amount = text.replace(/,/g, "").match(/^(₹|rs\.?|inr|\$)?\s*(\d+(?:\.\d+)?)\s*(lpa|lakhs?|lacs?|k|inr|rs\.?)?$/i);
      if (!amount) return "";
      const unit = (amount[3] || amount[1])?.toLowerCase();
      const lakhs = /\b(?:lpa|lakhs?|lacs?)\b/.test(units);
      if (unit === "$" && (lakhs || /\b(?:inr|rupees?)\b/.test(units))) return "";
      const multiplier = !unit ? 1 : unit === "k" ? 1000 : unit.startsWith("l") ? 100000 : 1;
      return String(Number(amount[2]) * multiplier / (lakhs && unit ? 100000 : 1));
    }
    if (key === "experience") return text.match(/^(\d+(?:\.\d+)?)\s*(?:years?|yrs?)?$/i)?.[1] || "";
    return text;
  }

  function findChoice(options, value, key) {
    const wanted = norm(value);
    if (!wanted) return null;
    const choices = options.filter(o => !o.disabled && o.getAttribute("aria-disabled") !== "true"
      && !/^(?:select|choose|please select|please choose)\b/i.test(o.textContent.trim()));
    const label = o => o.label || o.getAttribute("aria-label") || textOf(o.labels?.[0]) || textOf(o);
    const exact = choices.find(o => norm(label(o)) === wanted);
    if (exact) return exact;
    if (key === "noticePeriod") {
      const days = noticeDays(value);
      return days === null ? null : choices.find(o => noticeDays(label(o)) === days);
    }
    const byValue = choices.find(o => o.value && norm(o.value) === wanted);
    if (byValue) return byValue;
    const partial = choices.filter(o => {
      const text = norm(label(o));
      return text && ` ${text} `.includes(` ${wanted} `);
    });
    return partial.length === 1 ? partial[0] : null;
  }

  async function setValue(el, value, key, signals) {
    const tag = el.tagName;
    if (tag === "SELECT") {
      const opts = [...el.options];
      // Multi-select (common for "skills" pickers): tick every matching option.
      if (el.multiple) {
        const wanted = String(value).split(",").map((s) => s.trim()).filter(Boolean);
        let any = false;
        for (const w of wanted) {
          const raw = w.toLowerCase();
          // Exact match first (raw, then normalized) so "JavaScript" never
          // picks "Java" just because it appears earlier in the list.
          let hit = opts.find((o) => (o.text || "").trim().toLowerCase() === raw || (o.value || "").trim().toLowerCase() === raw)
            || opts.find((o) => norm(o.text) === norm(w) || norm(o.value) === norm(w));
          // Fallback: whole-word containment (avoids "Django" -> "Go").
          if (!hit) {
            const lv = norm(w);
            hit = lv && opts.find((o) => {
              const t = norm(o.text);
              return t && (t.startsWith(lv + " ") || t.endsWith(" " + lv) || t.includes(" " + lv + " "));
            });
          }
          if (hit) { hit.selected = true; any = true; }
        }
        if (any) {
          el.focus && el.focus();
          fire(el, "input", InputEvent, { data: value });
          fire(el, "change", Event);
          el.blur && el.blur();
        }
        return any;
      }
      const hit = findChoice(opts, value, key);
      if (hit) {
        el.focus && el.focus();
        el.selectedIndex = hit.index;
        fire(el, "input", InputEvent, { data: value });
        fire(el, "change", Event);
        el.blur && el.blur();
        return el.selectedIndex === hit.index;
      }
      return false;
    }
    if (el.matches("[role=radiogroup], fieldset")) {
      const options = [...el.querySelectorAll("input[type=radio], [role=radio]")];
      if (options.some(o => o.checked || o.getAttribute("aria-checked") === "true")) return false;
      const hit = findChoice(options, value, key);
      if (!hit) return false;
      hit.click();
      return hit.checked || hit.getAttribute("aria-checked") === "true";
    }
    if (el.type === "file") return false;
    if (el.matches("[role=combobox], [aria-haspopup=listbox], [role=listbox]")) {
      const list = el.matches("[role=listbox]");
      if (!list && el.getAttribute("aria-expanded") !== "true") el.click();
      const root = el.getRootNode();
      const getOptions = () => {
        const id = el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
        const container = id ? root.getElementById(id) || document.getElementById(id) : el;
        return [...(container?.querySelectorAll("[role=option]") || [])];
      };
      let options = getOptions();
      if (!options.length && !list) {
        await new Promise(resolve => setTimeout(resolve, 120));
        options = getOptions();
      }
      const hit = findChoice(options, value, key);
      if (hit) {
        hit.click();
        return hit.getAttribute("aria-selected") === "true" || !hit.isConnected
          || el.getAttribute("aria-expanded") === "false" || norm(el.value || textOf(el)) === norm(textOf(hit));
      }
      if (!list && el.getAttribute("aria-expanded") === "true") el.click();
      if (el.tagName !== "INPUT") return false;
    }
    // contenteditable / custom textbox roles
    if (el.isContentEditable && !/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) {
      try {
        el.focus && el.focus();
        el.textContent = value;
        el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, data: value }));
        fire(el, "change", Event);
        el.blur && el.blur();
        return true;
      } catch (e) { return false; }
    }
    if (!/^(INPUT|TEXTAREA)$/.test(tag) && !("value" in el)) return false;
    if (el.type === "number" || el.inputMode === "numeric" || el.inputMode === "decimal"
      || (el.type === "tel" && key !== "phone") || el.getAttribute("role") === "spinbutton") {
      value = numericValue(value, key, signals);
      if (!value) return false;
    }
    if (el.disabled || el.readOnly) return false;
    try { el.focus && el.focus(); } catch (e) { /* ignore */ }
    // Framework-safe native setter (React / Angular / Vue)
    try {
      const proto = tag === "TEXTAREA" ? HTMLTextAreaElement.prototype : tag === "INPUT" ? HTMLInputElement.prototype : Object.getPrototypeOf(el);
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (setter) setter.call(el, value);
      else el.value = value;
    } catch (e) {
      try { el.value = value; } catch (e2) { return false; }
    }
    fire(el, "input", InputEvent, { data: value });
    fire(el, "change", Event);
    el.blur?.();
    return String(el.value) !== "";
  }

  async function getProfile() {
    try {
      const stored = await chrome.storage.local.get(null);
      // Ignore internal meta keys (e.g. __qja_savedAt) — profile data only.
      const data = Object.fromEntries(
        Object.entries(stored || {}).filter(([k]) => !k.startsWith("__"))
      );
      const hasStored = Object.keys(data).some((k) => data[k] !== "" && data[k] != null);
      if (hasStored) return { ...EMPTY_PROFILE, ...data };
    } catch (e) { /* storage unavailable (edge cases) */ }
    return { ...EMPTY_PROFILE };
  }

  // Self-contained empty shape so content.js also works when injected alone
  // (manifest content script / keyboard shortcut), without profile.js.
  const EMPTY_PROFILE = {
    firstName: "", lastName: "", fullName: "", email: "", phone: "",
    address: "", street: "", city: "", state: "", zip: "", country: "",
    dob: "", gender: "", jobTitle: "", company: "", experience: "",
    currentCTC: "", expectedCTC: "", noticePeriod: "", linkedin: "",
    github: "", portfolio: "", website: "", skills: "", summary: "", coverLetter: "",
    authorization: "",
  };

  function splitFullName(full) {
    const parts = (full || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return {};
    if (parts.length === 1) return { firstName: parts[0] };
    return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
  }

  // Detect numbered single-skill slots ("Skill 1", "Skill 2", "Skill one").
  // Returns the slot number, or 0 for a general skills field.
  function numberedSkillIndex(signals) {
    const sig = Object.values(signals).flat().join(" ");
    const m = sig.match(/\bskill\s*([1-9])\b|\bskill\s*(one|two|three|four|five|six|seven|eight|nine)\b/);
    if (!m) return 0;
    if (m[1]) return Number(m[1]);
    const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
    return words[m[2]] || 0;
  }

  // ---- Resume upload: find the upload field and attach the saved file ----
  // The resume is picked once in the popup and stored as base64 in
  // chrome.storage.local. Here we rebuild it as a File and attach it to the
  // page's file input via DataTransfer (the only way browsers allow scripts
  // to attach a file without opening the native file picker).
  const RESUME_KEY = "__qja_resume";

  async function getResume() {
    try {
      const stored = await chrome.storage.local.get(RESUME_KEY);
      return stored?.[RESUME_KEY] || null;
    } catch (e) { return null; }
  }

  function resumeToFile(resume) {
    const raw = atob(resume.data || "");
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new File([bytes], resume.name || "resume.pdf", {
      type: resume.type || "application/pdf",
      lastModified: resume.lastModified || Date.now(),
    });
  }

  function acceptsResume(el) {
    const accept = ((el.getAttribute && el.getAttribute("accept")) || "").toLowerCase();
    if (!accept) return true;
    const allowsDocs = /resume|cv|pdf|doc|word|rtf|odt|text|octet-stream/.test(accept);
    if (allowsDocs) return true;
    // Skip photo/avatar-only inputs so we don't attach the resume to a photo field.
    const imageOnly = /image\/|\.(jpe?g|png|gif|webp|heic|bmp|svg)\b/.test(accept);
    return !imageOnly;
  }

  function fileInputScore(el) {
    let score = 0;
    const accept = ((el.getAttribute && el.getAttribute("accept")) || "").toLowerCase();
    let sig = "";
    try { sig = Object.values(signalsFor(el)).flat().join(" "); } catch (e) { /* ignore */ }
    const all = sig + " " + accept;
    if (/resume|curriculum|\bcv\b/.test(all)) score += 20;
    if (/\.pdf\b|\bpdf\b|docx?|msword|wordprocessing/.test(all)) score += 3;
    if (/upload|attach|application/.test(all)) score += 1;
    if (/photo|avatar|profile picture|headshot|passport/.test(sig)) score -= 10;
    if (accept && /image\//.test(accept)) score -= 10;
    return score;
  }

  function collectResumeInputs() {
    let all = [];
    try { all = deepCollectFillable(document); } catch (e) { return []; }
    return all.filter((el) => {
      try {
        if (!el || el.tagName !== "INPUT") return false;
        if ((el.type || "").toLowerCase() !== "file") return false;
        if (el.disabled) return false;
        return acceptsResume(el);
      } catch (e) { return false; }
    });
  }

  function attachFileToInput(input, file) {
    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      try {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files")?.set;
        if (setter) setter.call(input, dt.files);
        else input.files = dt.files;
      } catch (e) {
        try { input.files = dt.files; } catch (e2) { return false; }
      }
      if (!input.files || input.files.length === 0) return false;
      fire(input, "input", InputEvent, { data: null });
      fire(input, "change", Event);
      return !!(input.files && input.files.length > 0);
    } catch (e) { return false; }
  }

  // Last-resort fallback for custom dropzones with no visible <input type=file>.
  function attachViaDropzone(file) {
    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      const selector = [
        "[class*='drop' i]", "[data-testid*='drop' i]", "[data-test*='drop' i]",
        "[class*='upload' i]", "[data-testid*='upload' i]", "[data-test*='upload' i]",
        "[aria-label*='upload' i]", "[aria-label*='resume' i]",
      ].join(",");
      const nodes = Array.from(document.querySelectorAll(selector)).slice(0, 40);
      const target = nodes.find((n) => {
        const t = textOf(n) + " " + (n.getAttribute("class") || "") + " " + (n.getAttribute("aria-label") || "");
        return /drop|upload|attach|resume|cv|file/i.test(t);
      });
      if (!target) return false;
      const init = { bubbles: true, cancelable: true, composed: true, dataTransfer: dt };
      for (const type of ["dragenter", "dragover", "drop"]) {
        try { target.dispatchEvent(new DragEvent(type, init)); }
        catch (e) { try { target.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })); } catch (e2) { /* ignore */ } }
      }
      return true;
    } catch (e) { return false; }
  }

  async function uploadResume(opts) {
    opts = opts || {};
    const resume = await getResume();
    if (!resume || !resume.data) return { attached: false, reason: "no-resume" };
    const fileName = resume.name || "resume.pdf";
    let file;
    try { file = resumeToFile(resume); }
    catch (e) { return { attached: false, reason: "bad-resume", name: fileName }; }

    const inputs = collectResumeInputs();
    if (!inputs.length) {
      const dropped = attachViaDropzone(file);
      return dropped
        ? { attached: true, name: fileName, method: "dropzone" }
        : { attached: false, reason: "no-upload-field", name: fileName };
    }

    // Pick the input most likely meant for the resume (hidden inputs included).
    let best = null, bestScore = -Infinity;
    for (const el of inputs) {
      const score = fileInputScore(el);
      if (score > bestScore) { best = el; bestScore = score; }
    }
    if (!opts.force && best.files && best.files.length > 0) {
      return { attached: false, skipped: true, reason: "already-set", name: best.files[0]?.name || "" };
    }
    const ok = attachFileToInput(best, file);
    return ok
      ? { attached: true, name: fileName, method: "input" }
      : { attached: false, reason: "attach-failed", name: fileName };
  }

  async function fillAll() {
    const profile = await getProfile();
    const hasData = Object.values(profile).some((v) => typeof v === "string" ? v.trim() !== "" : v != null);
    if (!hasData) return { filled: 0, skipped: 0, total: 0, details: [], noProfile: true };
    // derive fullName if empty; split it if first/last empty
    if (!profile.fullName && (profile.firstName || profile.lastName)) {
      profile.fullName = `${profile.firstName || ""} ${profile.lastName || ""}`.trim();
    }
    if ((!profile.firstName || !profile.lastName) && profile.fullName) {
      const split = splitFullName(profile.fullName);
      if (!profile.firstName && split.firstName) profile.firstName = split.firstName;
      if (!profile.lastName && split.lastName) profile.lastName = split.lastName;
    }
    const els = deepCollectFillable(document);
    let filled = 0, skipped = 0;
    const details = [];
    const skillValues = (profile.skills || "").split(",").map((s) => s.trim()).filter(Boolean);
    for (const el of els) {
      try {
        if (el.disabled || el.readOnly || el.getAttribute("aria-disabled") === "true") continue;
        if (el.matches("[role=listbox][id]") && el.getRootNode().querySelector(
          `[aria-controls="${CSS.escape(el.id)}"], [aria-owns="${CSS.escape(el.id)}"]`
        )) continue;
        const group = el.matches("[role=radiogroup], fieldset");
        if (!group && (el.querySelector(controlSelector) || el.shadowRoot?.querySelector(controlSelector))) continue;
        const t = (el.type || "").toLowerCase();
        if (["password", "hidden", "submit", "file", "image", "reset", "radio", "checkbox"].includes(t)) continue;
        if (t === "button" && !el.matches("[role=combobox], [aria-haspopup=listbox]")) continue;
        // skip invisible placeholders but keep shadow-DOM els (offsetParent is
        // null inside closed layouts, so only skip display:none in light DOM)
        if (el.offsetParent === null && el.tagName !== "BODY") {
          try {
            const cs = window.getComputedStyle(el);
            if (cs && (cs.display === "none" || cs.visibility === "hidden")) continue;
          } catch (e) { /* ignore */ }
        }
        const cur = el.isContentEditable ? (el.textContent || "") : (el.value || "");
        if (cur && (el.tagName !== "SELECT" || el.selectedIndex > 0)) {
          skipped++;
          continue;
        }
        const signals = signalsFor(el);
        const key = matchField(el, signals);
        if (key && profile[key]) {
          let value = profile[key];
          if (key === "skills") {
            const slot = numberedSkillIndex(signals);
            if (slot) value = skillValues[slot - 1] || "";
          }
          if (value && await setValue(el, value, key, signals)) {
            filled++;
            details.push({ key, tag: el.tagName });
            try {
              el.style.outline = "2px solid #22c55e";
              setTimeout(() => { try { el.style.outline = ""; } catch (e) {} }, 2500);
            } catch (e) { /* custom els may not have style */ }
          }

        }
      } catch (e) { /* per-field fault tolerance */ }
    }
    // Auto-attach the saved resume if this frame has an upload field.
    // Never let a resume hiccup break field filling.
    let resume = null;
    try { resume = await uploadResume(); } catch (e) { /* ignore */ }
    return { filled, skipped, total: els.length, details, resume };
  }

  window.__qja_fill = fillAll;
  window.__qja_uploadResume = uploadResume;

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.action === "FILL") {
      fillAll().then(sendResponse);
      return true; // async
    }
    if (msg?.action === "UPLOAD_RESUME") {
      uploadResume({ force: !!msg.force }).then(sendResponse);
      return true; // async
    }
    if (msg?.action === "PING") sendResponse({ ok: true });
  });
})();
