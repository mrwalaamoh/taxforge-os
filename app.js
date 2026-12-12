"use strict";
/* TAXFORGE OS — واجهة النموذج الأولي.
   كل القواعد تُقرأ من data/laws.json (القانون بيانات لا كود).
   لا توجد نسبة واحدة مكتوبة في هذا الملف. */

let LAWS = null, KB = null, SYNTH = null, ANALYSIS = null, LAWTEXT = null;
const fmt = n => (n === null || n === undefined || isNaN(n)) ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 });
const pct = n => (n === null || n === undefined) ? "—" : (Number.isInteger(n) ? String(n) : String(n)) + "%";
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* ---------------------------------------------------------- التبويبات */
const TAB_IDS = ["lawcode", "wallet", "checklist", "assistant", "cliff", "dashboard", "analysis", "amendments", "mydata", "feasibility"];
function showTab(id) {
  if (!TAB_IDS.includes(id)) id = "lawcode";
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x.dataset.tab === id));
  document.querySelectorAll(".panel").forEach(x => x.classList.toggle("active", x.id === "tab-" + id));
  window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => {
  location.hash = "tab=" + b.dataset.tab;
  showTab(b.dataset.tab);
}));
function tabFromHash() {
  const m = (location.hash || "").match(/tab=([a-z]+)/);
  return m ? m[1] : "lawcode";
}
window.addEventListener("hashchange", () => showTab(tabFromHash()));

/* ------------------------------------------------- محرك القواعد (مرآة engine.py) */
function lawById(id) { return LAWS.laws.find(l => l.id === id); }
function sysInfo() { return lawById("law6_2025").simplified_system; }

function findBracket(turnover, brackets) {
  const last = brackets.length - 1;
  for (let i = 0; i < brackets.length; i++) {
    const b = brackets[i];
    if (turnover >= b.min_egp && (turnover < b.max_egp || (i === last && turnover <= b.max_egp))) return b;
  }
  return null;
}

function simplifiedTax(turnover, toleranceUsed) {
  const sys = sysInfo(), cap = sys.turnover_cap_egp, tol = sys.tolerance_cap_egp;
  const law = lawById("law6_2025");
  const base = { turnover: turnover, cap_egp: cap, tolerance_cap_egp: tol, citation: law.title };
  if (turnover <= cap) {
    const b = findBracket(turnover, sys.brackets);
    return Object.assign(base, {
      status: "eligible", eligible: true, bracket_label: b.label, rate_pct: b.rate_pct,
      tax_egp: Math.round(turnover * b.rate_pct) / 100, article: b.article || "م10"
    });
  }
  if (turnover <= tol && !toleranceUsed) {
    const rate = sys.brackets[sys.brackets.length - 1].rate_pct;
    return Object.assign(base, {
      status: "tolerance", eligible: true, bracket_label: "داخل هامش السماح — البند (5) من المادة 10",
      rate_pct: rate, tax_egp: Math.round(turnover * rate) / 100, article: "م10 فقرة أخيرة",
      note: "تجاوزت الحد بـ" + fmt(turnover - cap) + " جنيه، وداخل هامش السماح " + sys.tolerance_pct + "% ولمرة واحدة خلال الخمس سنوات: تستمر بنسبة " + rate + "%. التكرار أو تجاوز " + fmt(tol) + " جنيه ينهي الاستفادة من السنة التالية."
    });
  }
  return Object.assign(base, {
    status: "ineligible", eligible: false, article: "م10 فقرة أخيرة",
    reason: turnover > tol
      ? "تجاوز حجم الأعمال هامش السماح (24 مليون جنيه) — تنتهي الاستفادة من السنة التالية (م10 فقرة أخيرة)"
      : "سبق استخدام هامش السماح 20% مرة واحدة — التجاوز الثاني ينهي الاستفادة من السنة التالية (م10 فقرة أخيرة)"
  });
}

function eligibility(p) {
  const out = [];
  const L6 = lawById("law6_2025"), L5 = lawById("law5_2025"), L7 = lawById("law7_2025"),
        D = lawById("decision420_2025"), L152 = lawById("law152_2026");
  const cap = sysInfo().turnover_cap_egp;
  const tax = simplifiedTax(p.turnover, p.tolerance_used);

  if (p.activity_splitting) {
    out.push({ id: "law6_2025", status: "not_applies", title: L6.short, article: "م4/2", citation: L6.title,
      reason: "تقسيم النشاط بغير مبرر اقتصادي يُخرج المشروع من نطاق القانون (م4/2)، وعبء الإثبات على المصلحة" });
  } else if (p.consulting_single_client) {
    out.push({ id: "law6_2025", status: "not_applies", title: L6.short, article: "م4/1", citation: L6.title,
      reason: "أنشطة الاستشارات المهنية التي يتحقق 90% على الأقل من حجم أعمالها من شخص أو شخصين مستبعدة (م4/1)" });
  } else if (tax.status === "eligible") {
    out.push({ id: "law6_2025", status: "applies", title: L6.short, article: "م1، م10", citation: L6.title,
      reason: "حجم أعمالك (" + fmt(p.turnover) + " ج) داخل حد الـ" + fmt(cap) + " ج — يمكنك طلب الاستفادة" });
  } else if (tax.status === "tolerance") {
    out.push({ id: "law6_2025", status: "conditional", title: L6.short, article: "م10 فقرة أخيرة", citation: L6.title,
      reason: tax.note });
  } else {
    out.push({ id: "law6_2025", status: "not_applies", title: L6.short, article: "م10 فقرة أخيرة", citation: L6.title,
      reason: tax.reason });
  }

  if (p.has_dispute || p.has_unfiled) {
    out.push({ id: "law5_2025", status: "expired", title: L5.short, article: "م3، م6 + قرار 167/2025", citation: L5.title,
      reason: "موقفك كان يدخل في نطاق قانون 5/2025، لكن مهل التقديم انتهت في 12/8/2025 بقرار 167/2025 — لا يمكن التقديم عليه اليوم" });
    out.push({ id: "law152_2026", status: "conditional", title: L152.short, article: "م1", citation: L152.title,
      reason: "المسار المتاح حاليًا لإنهاء المنازعة: طلب بموجب القانون 152 لسنة 2026 قبل 31/12/2026" });
  } else {
    out.push({ id: "law5_2025", status: "not_applies", title: L5.short, article: "م3، م4، م5", citation: L5.title,
      reason: "لا توجد لديك منازعات أو إقرارات سابقة معلقة بحسب إفادتك" });
  }

  out.push({ id: "law7_2025", status: (p.has_dispute || p.has_unfiled) ? "conditional" : "applies",
    title: L7.short, article: "م45 مكررًا", citation: L7.title,
    reason: (p.has_dispute || p.has_unfiled)
      ? "سقف مقابل التأخير 100% من أصل الضريبة ينطبق على موقفك القائم (م45 مكررًا)"
      : "سقف مقابل التأخير 100% من أصل الضريبة سارٍ على جميع الممولين" });

  const inScope = !p.activity_splitting && !p.consulting_single_client && (tax.status === "eligible" || tax.status === "tolerance");
  out.push({ id: "decision420_2025", status: inScope ? "conditional" : "not_applies",
    title: D.short, article: "م1-م3", citation: D.title,
    reason: inScope
      ? "النماذج والسجلات المبسطة التي ستلتزم بها بعد قبول طلب الاستفادة: نموذج 1/10، والإقرار 20 إقرارات، وخمسة سجلات ودفاتر"
      : "لا ينطبق لعدم دخولك في نطاق النظام المبسط" });
  return out;
}

function docsAndSteps(p) {
  const st = {}; eligibility(p).forEach(r => st[r.id] = r.status);
  let docs = [], steps = [];
  if (st.law152_2026 === "conditional") steps = steps.concat(lawById("law152_2026").steps);
  if (st.law6_2025 === "applies" || st.law6_2025 === "conditional") {
    docs = docs.concat(lawById("law6_2025").documents);
    docs = docs.concat(lawById("decision420_2025").records.map(r => r.type + ": " + r.item));
    steps = steps.concat(lawById("law6_2025").steps);
  }
  return { docs: [...new Set(docs)], steps };
}

/* ------------------------------------------------------ القانون ككود */
function srcLabel(url) {
  if (/\.pdf$/i.test(url) || url.includes(".pdf")) return "النص الرسمي (PDF) — " + (url.includes("eta.gov.eg") ? "eta.gov.eg" : "الوقائع المصرية");
  return "الموقع الرسمي";
}

const STATUS_AR = { applies: "ينطبق", not_applies: "لا ينطبق", conditional: "ينطبق بشرط", expired: "انتهت مهلته" };

function renderLaws() {
  const meta = LAWS._meta;
  $("#verify-strip").innerHTML =
    `<div class="vbadge">${(ANALYSIS && ANALYSIS.coverage) ? ANALYSIS.coverage.figures_verified : meta.verified_count} قيمة قانونية مطابقة للنص الرسمي</div>
     <div class="vbadge soft">آخر مراجعة: ${meta.last_review}</div>
     <div class="vbadge soft">${LAWS.laws.length} أدوات تشريعية مُرمّزة</div>
     <div class="cite">${esc(meta.review_basis)}</div>`;

  const raw = JSON.stringify(LAWS, null, 1);
  $("#laws-json").textContent = raw.slice(0, 5000) + "\n… (الملف الكامل: data/laws.json — " + Math.round(raw.length / 1024) + " كيلوبايت)";

  $("#laws-list").innerHTML = LAWS.laws.map(l => {
    let extra = "";
    if (l.simplified_system) {
      const s = l.simplified_system;
      const rows = s.brackets.map(b =>
        `<tr><td>${esc(b.label)}</td><td class="rate">${b.rate_pct}%</td><td class="art">${b.article || ""}</td></tr>`).join("");
      extra = `<table><tr><th>شريحة حجم الأعمال السنوي</th><th>النسبة من حجم الأعمال</th><th>المرجع</th></tr>${rows}</table>
        <p class="cite"><strong>أساس الحساب:</strong> ${esc(s.basis)}<br>
        <strong>هامش السماح:</strong> ${esc(s.tolerance_note)}</p>`;
    }
    const conds = (l.key_conditions || []).map(c => `<li>${esc(c)}</li>`).join("");
    const excl = (l.exclusions || []).length
      ? `<strong>مستبعد من القانون:</strong><ul>${l.exclusions.map(e => `<li>${esc(e.label)} <span class="art">${e.article}</span></li>`).join("")}</ul>` : "";
    const recs = (l.records || []).length
      ? `<strong>السجلات والدفاتر والمستندات:</strong><ul>${l.records.map(r => `<li>${esc(r.type)}: ${esc(r.item)} <span class="art">${r.article}</span></li>`).join("")}</ul>` : "";
    const ben = (l.benefits || []).length
      ? `<details><summary>الإعفاءات والمزايا (${l.benefits.length})</summary><ul>${l.benefits.map(b => `<li>${esc(b.text)} <span class="art">${b.article}</span></li>`).join("")}</ul></details>` : "";
    const obl = (l.obligations || []).length
      ? `<details><summary>الالتزامات (${l.obligations.length})</summary><ul>${l.obligations.map(b => `<li>${esc(b.text)} <span class="art">${b.article}</span></li>`).join("")}</ul></details>` : "";
    const dl = (l.deadlines || []).length
      ? `<strong>المهل:</strong><ul>${l.deadlines.map(d => `<li>${esc(d.label)} — ${d.extended_to} ${d.closed ? '<span class="tag-closed">منتهية</span>' : ""}</li>`).join("")}</ul>` : "";
    return `<article class="law-card">
      <h3>${esc(l.title)}</h3>
      <div class="meta">النشر: ${esc(l.published.gazette)} — ${esc(l.published.issue)} — ${l.published.date} • العمل به: ${l.effective}
        <br>الحالة: ${esc(l.status)}
        <br>المصدر: <a href="${esc(l.source_url)}" target="_blank" rel="noopener" title="${esc(l.source_url)}">${srcLabel(l.source_url)}</a></div>
      <p>${esc(l.summary)}</p>${extra}
      ${dl}
      ${conds ? `<strong>شروط أساسية:</strong><ul>${conds}</ul>` : ""}
      ${excl}${recs}${ben}${obl}
      <details><summary>المواد المرجعية</summary><ul>${l.articles.map(a => `<li><span class="art">${esc(a.ref)}</span> ${esc(a.gist)}</li>`).join("")}</ul></details>
      ${(l.notes || []).length ? `<p class="cite">${l.notes.map(n => "• " + esc(n)).join("<br>")}</p>` : ""}
    </article>`;
  }).join("");

  $("#w-sector").innerHTML = LAWS.sectors.map(s => `<option>${esc(s)}</option>`).join("");
  $("#laws-list").insertAdjacentHTML("afterbegin", userBanner());
}

/* -------------------------------------------------- محفظة المواطن */
function renderWalletResult(p) {
  let html = "<h3>خريطة أهليتك</h3>" + eligibility(p).map(r =>
    `<div class="elig ${r.status}"><span class="st">${STATUS_AR[r.status] || r.status}</span>
      <strong>${esc(r.title)}:</strong> ${esc(r.reason)}
      <span class="art">${esc(r.article || "")}</span>
      <div class="cite">المرجع: ${esc(r.citation)}</div></div>`).join("");

  const t = simplifiedTax(p.turnover, p.tolerance_used);
  if (t.eligible) {
    html += `<div class="tax-big">ضريبتك الاسترشادية في النظام المبسط: ${fmt(t.tax_egp)} جنيه سنويًا<br>
      <small>الشريحة: ${esc(t.bracket_label)} × ${t.rate_pct}% من حجم الأعمال (${esc(t.article)}) — تقدير استرشادي غير ملزم</small></div>`;
    if (t.status === "tolerance") html += `<div class="finding small">${esc(t.note)}</div>`;
  } else {
    html += `<div class="tax-big warn">${esc(t.reason)} (الحد ${fmt(t.cap_egp)} ج — هامش السماح حتى ${fmt(t.tolerance_cap_egp)} ج) — لا توجد حاسبة مبسطة لحالتك في هذا النموذج</div>`;
  }
  const ds = docsAndSteps(p);
  if (ds.docs.length) html += `<h3>مستنداتك وسجلاتك</h3><ul class="docs">${ds.docs.map(d => `<li>${esc(d)}</li>`).join("")}</ul>`;
  if (ds.steps.length) html += `<h3>خطواتك بالترتيب</h3><ol class="steps">${ds.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>`;
  html += `<button class="primary" onclick="window.print()">طباعة / حفظ ملفي PDF</button>
    <p class="cite">ملف استرشادي مولّد آليًا من قواعد data/laws.json — راجع مأموريتك أو مستشارك قبل أي إجراء رسمي.</p>`;
  $("#wallet-result").innerHTML = html;
}

$("#wallet-form").addEventListener("submit", e => {
  e.preventDefault();
  const t = validateTurnoverField("w-turnover", "w-turnover-err", true);
  if (!t.ok) {
    $("#wallet-result").innerHTML = `<div class="finding small">لم أحسب شيئًا بعد: ${esc(t.error)}</div>`;
    return;
  }
  LAST_PROFILE = {
    turnover: t.value,
    sector: $("#w-sector").value,
    has_dispute: $("#w-dispute").checked,
    has_unfiled: $("#w-unfiled").checked,
    consulting_single_client: $("#w-consulting").checked,
    activity_splitting: $("#w-splitting").checked,
    tolerance_used: $("#w-tolerance").checked
  };
  renderWalletResult(LAST_PROFILE);
  $("#wallet-result").scrollIntoView({ behavior: "smooth" });
});


/* ------------------------------------------------ قائمة التحقق القابلة للطباعة */
function checklistItems(p) {
  const st = {}; eligibility(p).forEach(r => st[r.id] = r.status);
  const inScope = st.law6_2025 === "applies" || st.law6_2025 === "conditional";
  const items = [];

  if (st.law152_2026 === "conditional") {
    items.push({
      step: "قدّم طلب إنهاء المنازعة قبل 31 ديسمبر 2026",
      detail: "بيان الفترات وأنواع الضرائب وأرقام الدعاوى أو الطعون، على نموذج القرار 450 لسنة 2026",
      where: "منظومة المصلحة الإلكترونية (ssp.eta.gov.eg) أو المأمورية المختصة — تأكد من القناة عند التقديم",
      ref: "قانون 152/2026 م1 + قرار 450/2026",
      risk: "بعد 31/12/2026 لا تُقبل الطلبات الجديدة بموجب هذا القانون"
    });
  }

  if (!inScope) {
    items.push({
      step: "راجع موقفك مع المأمورية قبل أي إجراء",
      detail: "حجم أعمالك أو نشاطك يخرجك من نطاق النظام المبسط، فتخضع للنظام العام (الضريبة على صافي الربح) ولسجلاته",
      where: "المأمورية المختصة أو مستشار ضريبي",
      ref: "قانون 6/2025 م4 وم10 (الفقرة الأخيرة)",
      risk: "الاستمرار في حساب ضريبتك كنسبة من حجم الأعمال بعد خروجك من النظام يُنتج رصيدًا مستحقًا عند الفحص"
    });
    return items;
  }

  items.push({
    step: "ثبّت رقم «حجم الأعمال» من بيانات المصلحة، لا من تقديرك",
    detail: "آخر ربط نهائي، أو آخر إقرار، أو بيانات الفاتورة الإلكترونية — هذا هو الرقم الذي ستُحسب عليه نسبتك",
    where: "المأمورية / بوابة المصلحة",
    ref: "قانون 6/2025 م2",
    risk: "الاعتماد على تقدير شخصي يخالف بيانات المصلحة يفتح خلافًا في التطبيق"
  });
  items.push({
    step: "راجع الاستبعادات قبل أن تتقدم",
    detail: "استشارات مهنية 90% من عميل أو عميلين، أو تقسيم نشاط بغير مبرر اقتصادي",
    where: "تقييم ذاتي، ثم مراجعة مع مستشارك",
    ref: "قانون 6/2025 م4",
    risk: "التقديم مع وجود استبعاد يعني رفض الاستفادة لاحقًا، وقد يُنظر إلى النشاط المقسَّم بغير مبرر"
  });
  items.push({
    step: "قدّم طلب الاستفادة بالنموذج (1/10 طلبات)",
    detail: "إلكترونيًا على موقع المصلحة — النظام اختياري ولا يسري تلقائيًا",
    where: "الموقع الإلكتروني لمصلحة الضرائب",
    ref: "قرار وزير المالية 420/2025 م1",
    risk: "الاستمرار بلا طلب يعني البقاء في النظام العام مع كل التزاماته"
  });
  items.push({
    step: "انضم إلى منظومة الفاتورة أو الإيصال الإلكتروني",
    detail: "وفق مراحل الإلزام التي يصدر بها قرار من رئيس المصلحة، وأصدر الفواتير أو الإيصالات",
    where: "منظومة المصلحة الإلكترونية",
    ref: "قانون 6/2025 م3/2",
    risk: "عدم الانضمام يُفقدك شرط الاستفادة من الحوافز"
  });
  items.push({
    step: "امسك السجلات المبسطة الخمسة",
    detail: "سجل الأصول الثابتة، سجل مخزون الخامات، دفتر يومية المبيعات، دفتر يومية المشتريات، دفتر ملخص الضريبة — إلكترونيًا أو ورقيًا",
    where: "لديك، بلا تقديم",
    ref: "قرار 420/2025 م3 + قانون 6/2025 م13",
    risk: "غياب السجلات يُضعف موقفك عند أي مراجعة، ويُفقدك الإعفاء من السجلات العامة بلا مقابل"
  });
  items.push({
    step: "قدّم الإقرار السنوي على النموذج (20 إقرارات)",
    detail: "في المواعيد المقررة في قانون الإجراءات الضريبية الموحد",
    where: "الموقع الإلكتروني للمصلحة",
    ref: "قانون 6/2025 م12 + قرار 420/2025 م2",
    risk: "التأخر في الإقرار يُفقدك شرط الاستفادة (م3/1)، ويستحق مقابل تأخير بسقف 100% من أصل الضريبة (قانون 7/2025 م45 مكررًا)"
  });
  items.push({
    step: "قدّم إقرار القيمة المضافة عن كل ثلاثة أشهر",
    detail: "خلال الشهر التالي لانتهاء الفترة، مقترنًا بالسداد — إن كنت مسجلًا في القيمة المضافة",
    where: "الموقع الإلكتروني للمصلحة",
    ref: "قانون 6/2025 م12",
    risk: "التأخر يعرّضك لمقابل التأخير، وسقفه 100% من أصل الضريبة"
  });
  items.push({
    step: "إن كان لديك عاملون: قدّم إقرار التسوية السنوية للمرتبات",
    detail: "مقترنًا بالسداد",
    where: "الموقع الإلكتروني للمصلحة",
    ref: "قانون 6/2025 م12",
    risk: "التأخر في توريد المستقطع يستوجب تعويضًا 12.5% إضافة إلى الأصل ومقابل التأخير (قانون 7/2025 م75 مكررًا 1)"
  });
  items.push({
    step: "احتفظ بما يثبت بقاءك داخل الحد — وراجع نموك سنويًا",
    detail: "تجاوز الحد بنسبة لا تجاوز " + sysInfo().tolerance_pct + "% ولمرة واحدة يبقيك في النظام بنسبة " + sysInfo().brackets[sysInfo().brackets.length - 1].rate_pct + "%; التكرار أو تجاوز " + fmt(sysInfo().tolerance_cap_egp) + " جنيه ينهي الاستفادة من السنة التالية",
    where: "ملفك",
    ref: "قانون 6/2025 م10 (الفقرة الأخيرة)",
    risk: "عدم متابعة الحد يعني الخروج من النظام دون استعداد للالتزامات الجديدة"
  });
  return items;
}

function renderChecklist(p) {
  const items = checklistItems(p);
  const inScope = items.length && !items[0].step.startsWith("راجع موقفك");
  const html = `
    <div class="print-head">
      <h3>قائمة تحقق المواطن — TAXFORGE OS</h3>
      <p class="cite">حجم الأعمال: ${fmt(p.turnover)} جنيه • الحالة: ${inScope ? "داخل نطاق النظام المبسط" : "خارج نطاق النظام المبسط"} • تاريخ الإنشاء: ${new Date().toLocaleDateString("en-GB")}</p>
    </div>
    <table class="checklist">
      <tr><th class="cbox"></th><th>#</th><th>الخطوة</th><th>التفصيل</th><th>الجهة / القناة</th><th>المرجع</th><th>لو أخطأت</th></tr>
      ${items.map((it, i) => `<tr>
        <td class="cbox">☐</td><td>${i + 1}</td>
        <td><strong>${esc(it.step)}</strong></td>
        <td>${esc(it.detail)}</td>
        <td>${esc(it.where)}</td>
        <td class="art">${esc(it.ref)}</td>
        <td class="risk">${esc(it.risk)}</td></tr>`).join("")}
    </table>
    <p class="cite">هذه القائمة استرشادية ومولّدة من قواعد data/laws.json، وليست بديلًا عن تعليمات المأمورية. اطبعها وخذها معك.</p>
    <button class="primary" onclick="window.print()">طباعة القائمة</button>`;
  $("#check-result").innerHTML = html;
}

$("#check-form").addEventListener("submit", e => {
  e.preventDefault();
  const t = validateTurnoverField("c-turnover", "c-turnover-err", true);
  if (!t.ok) {
    $("#check-result").innerHTML = `<div class="finding small">لم أجهّز القائمة: ${esc(t.error)}</div>`;
    return;
  }
  renderChecklist({
    turnover: t.value,
    has_dispute: $("#c-dispute").checked,
    has_unfiled: $("#c-unfiled").checked,
    consulting_single_client: $("#c-consulting").checked,
    activity_splitting: $("#c-splitting").checked,
    tolerance_used: false
  });
  $("#check-result").scrollIntoView({ behavior: "smooth" });
});

/* ------------------------------------------------ المساعد: من نصوص القانون، مع أسئلة توضيحية */
let ASST = null;                 // محرك الإجابات (assistant.js)
let ASK_PROFILE = {};            // ما نعرفه عن السائل: نشاط، حجم أعمال، إقرارات
let LAST_ASK = "";               // آخر سؤال، لإعادة طرحه بعد إجابة توضيحية

const TURNOVER_CHOICES = {
  "أقل من 500 ألف": 250000,
  "من 500 ألف إلى أقل من 2 مليون": 1000000,
  "من 2 إلى أقل من 10 ملايين": 5000000,
  "من 10 إلى 20 مليونًا": 15000000,
  "أكثر من 20 مليونًا": 25000000
};

function styleOf(q) { return TF_STYLE.detectStyle(q); }

function answerHTML(result, style) {
  const coll = style.register === "colloquial";
  const c = result.card;
  const head = coll ? (c.head.colloquial || c.head.formal) : c.head.formal;
  const tail = coll ? (c.tail.colloquial || c.tail.formal) : c.tail.formal;
  let html = head ? `<p class="a-head">${esc(head)}</p>` : "";
  if (c.facts.length) html += `<ul class="a-facts">${c.facts.map(f => `<li>${esc(f)}</li>`).join("")}</ul>`;
  if (tail) html += `<p class="a-tail">${esc(tail)}</p>`;
  if (c.article) html += `<div class="a-ref">المرجع: ${esc(ASST.refLine(c.instrument, c.article))}
    <br>تنبيه: إجابة استرشادية لا تُعد رأيًا ملزمًا للمصلحة أو فتوى ضريبية.</div>`;
  if (c.clarify) {
    const q = coll ? c.clarify.question.colloquial : c.clarify.question.formal;
    html += `<div class="a-ask"><strong>${esc(q)}</strong><div class="chips">
      ${c.clarify.question.options.map(o => `<button type="button" class="chip" data-slot="${esc(c.clarify.slot)}" data-val="${esc(o)}">${esc(o)}</button>`).join("")}
    </div></div>`;
  }
  return html;
}

function applyChip(slot, value) {
  if (slot === "turnover") {
    const v = TURNOVER_CHOICES[value];
    if (v) { ASK_PROFILE.turnover = v; ASK_PROFILE.assumed = true; }
  } else if (slot === "activity") {
    ASK_PROFILE.activity = value;
  } else if (slot === "filed") {
    ASK_PROFILE.filed = value;
  } else if (slot === "dispute") {
    ASK_PROFILE.dispute = value === "نعم";
  }
  if (LAST_ASK) askAssistant(LAST_ASK, { echo: false });
}

function wireChips(container) {
  container.querySelectorAll(".chip").forEach(btn => {
    btn.addEventListener("click", () => applyChip(btn.dataset.slot, btn.dataset.val));
  });
}

function askAssistant(qRaw, opts) {
  const o = opts || {};
  const chat = $("#chat");
  if (!ASST) return;
  LAST_ASK = qRaw;
  if (o.echo !== false) {
    chat.insertAdjacentHTML("beforeend", `<div class="msg user"></div>`);
    chat.lastElementChild.textContent = qRaw;
  }
  const style = styleOf(qRaw);
  const result = ASST.ask(qRaw, ASK_PROFILE);
  const why = `<div class="why">لماذا هذه الإجابة: ${esc(style.reasons.join(" • "))}
    <span class="cite">النوع: ${esc(result.kind)} • النية: ${esc(result.intent || "—")}</span></div>`;
  const node = document.createElement("div");
  node.className = "msg bot" + (result.kind === "refuse" ? " refusal" : "");
  node.innerHTML = answerHTML(result, style) + why;
  chat.appendChild(node);
  wireChips(node);
  recordQuestion(result.card.article ? (result.intent || "سؤال") : "(خارج النصوص)");
  chat.scrollTop = chat.scrollHeight;

  /* نفس الإجابة في الشاشة الأولى إن كان السؤال جاء منها */
  const hero = $("#hero-answer");
  if (hero && o.hero) {
    hero.innerHTML = answerHTML(result, style);
    wireChips(hero);
  }
  return result;
}

function renderSuggestions(list) {
  $("#suggestions").innerHTML = list.slice(0, 3).map(() => `<button class="chip"></button>`).join("");
  [...$("#suggestions").children].forEach((c, i) => { c.textContent = list[i]; c.onclick = () => askAssistant(list[i]); });
}
$("#ask-form").addEventListener("submit", e => {
  e.preventDefault();
  const v = $("#ask-input").value.trim();
  if (v) { askAssistant(v); $("#ask-input").value = ""; }
});
function recordQuestion(title) {
  const key = "taxforge_topq";
  const data = JSON.parse(localStorage.getItem(key) || "{}");
  data[title] = (data[title] || 0) + 1;
  localStorage.setItem(key, JSON.stringify(data));
  renderTopQ();
}
function renderTopQ() {
  const data = JSON.parse(localStorage.getItem("taxforge_topq") || "{}");
  const rows = Object.entries(data).sort((a, b) => b[1] - a[1]);
  $("#dash-topq").innerHTML = rows.length
    ? `<table><tr><th>الموضوع</th><th>مرات الطلب في هذه الجلسة</th></tr>${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${r[1]}</td></tr>`).join("")}</table>`
    : `<p class="cite">لا أسئلة بعد في هذه الجلسة — اسأل المساعد وستظهر هنا فورًا. (في التشغيل الرسمي تُبنى من سجلات مجمعة دون بيانات شخصية.)</p>`;
}

/* ------------------------------------------------ كاشف الحدود */
function renderCliff() {
  const sys = sysInfo(), cap = sys.turnover_cap_egp, tol = sys.tolerance_cap_egp;
  const slider = $("#cliff-slider"), marginSlider = $("#margin-slider");

  const card = (t, label) => {
    const r = simplifiedTax(t, false);
    if (r.eligible) {
      return `<div class="cmp"><h3>${label}: ${fmt(t)} جنيه</h3>
        النظام: <strong>المبسط</strong> (${r.status === "tolerance" ? "داخل هامش السماح" : "داخل الحد"})<br>
        الشريحة: ${esc(r.bracket_label)}<br>النسبة: <strong>${r.rate_pct}%</strong> من حجم الأعمال<br>
        الضريبة الاسترشادية: <strong>${fmt(r.tax_egp)} جنيه/سنة</strong><br>
        الالتزامات: إقرار سنوي + إقرار قيمة مضافة ربع سنوي + خمسة سجلات ودفاتر مبسطة
        <div class="cite">المرجع: ${esc(r.article)} — ${esc(r.citation)}</div></div>`;
    }
    return `<div class="cmp over"><h3>${label}: ${fmt(t)} جنيه</h3>
      النظام: <strong>العام</strong> — انتهت الاستفادة من السنة التالية<br>${esc(r.reason)}
      <br>الالتزامات: ضريبة على صافي الربح + دفاتر وسجلات عامة + فحص غير مقيّد بخمس سنوات + فقدان الإعفاءات
      <div class="cite">المرجع: ${esc(r.article)} — ${esc(r.citation)}</div></div>`;
  };

  function update() {
    const v = parseFloat(slider.value), margin = parseFloat(marginSlider.value);
    const r = simplifiedTax(v, false);
    $("#cliff-val").textContent = fmt(v);
    $("#margin-val").textContent = margin;
    const live = $("#cliff-live");
    live.className = "cliff-live" + (r.eligible ? "" : " over") + (r.status === "tolerance" ? " warn" : "");
    live.innerHTML = r.eligible
      ? (r.status === "tolerance"
        ? `داخل هامش السماح ${sysInfo().tolerance_pct}% — النسبة ${r.rate_pct}% ⇒ ضريبة استرشادية ${fmt(r.tax_egp)} جنيه (لمرة واحدة خلال الخمس سنوات)`
        : `داخل النظام المبسط — شريحة ${r.rate_pct}% ⇒ ضريبة استرشادية ${fmt(r.tax_egp)} جنيه`)
      : `خارج النظام المبسط — تجاوزت ${fmt(tol)} جنيه، فتنتهي الاستفادة من السنة التالية`;

    const generalRate = LAWS.general_system.effective_rate_on_profit_pct;
    const be = sys.brackets[sys.brackets.length - 1].rate_pct / generalRate * 100;
    const atCapSimplified = cap * sys.brackets[sys.brackets.length - 1].rate_pct / 100;
    const atCapGeneral = cap * (margin / 100) * (generalRate / 100);
    $("#breakeven").innerHTML =
      `نقطة التعادل: هامش ربح <strong>${be.toFixed(2)}%</strong> — فوقه تكون ضريبة النظام العام أكبر، وتحته أصغر.
       عند 20 مليونًا وهامش ${margin}%: المبسط ${fmt(atCapSimplified)} ج مقابل العام ${fmt(atCapGeneral)} ج
       (بافتراض سعر ${generalRate}% على صافي الربح).`;

    $("#cliff-compare").innerHTML = card(cap - 100000, "قبل الحد") + card(tol, "عند نهاية هامش السماح") + card(tol + 1, "بعد هامش السماح بجنيه");
    $("#cliff-finding").innerHTML = `<strong>ما يقوله النص:</strong> ${esc(ANALYSIS ? ANALYSIS.cliff_finding : "")}
      <div class="cite">المرجع: المادة 10 — الفقرة الأخيرة من قانون 6 لسنة 2025.</div>`;
  }
  slider.addEventListener("input", update);
  marginSlider.addEventListener("input", update);
  const p = hashParams();
  if (p.cliff) slider.value = p.cliff;
  update();

  const rows = ANALYSIS ? ANALYSIS.boundaries : [];
  $("#cliff-boundaries").innerHTML = `<h3>جدول الحدود المحسوب</h3>
    <table><tr><th>حجم الأعمال (جنيه)</th><th>الحالة</th><th>النسبة</th><th>الضريبة (جنيه)</th><th>المرجع</th></tr>
    ${rows.map(r => `<tr><td>${fmt(r.turnover)}</td><td>${r.status === "eligible" ? "داخل الحد" : r.status === "tolerance" ? "هامش سماح" : "خارج"}</td>
      <td>${r.actual_rate === null || r.actual_rate === undefined ? "—" : r.actual_rate + "%"}</td>
      <td>${r.actual_tax === null || r.actual_tax === undefined ? "—" : fmt(r.actual_tax)}</td>
      <td class="art">${esc(r.article || "")}</td></tr>`).join("")}</table>`;
}

/* ------------------------------------------------ لوحة الوزارة */
function renderDashboard() {
  if (!SYNTH) { $("#dash-kpis").innerHTML = "<p>تعذر تحميل synthetic_summary.json — شغّل: python3 engine.py</p>"; return; }
  const L = SYNTH.law6, F = SYNTH.friction_signals;
  const kpis = [
    [fmt(SYNTH.population), "ممول اصطناعي في مجتمع المحاكاة (بذرة ثابتة)"],
    [fmt(L.eligible_count) + " (" + L.eligible_pct + "%)", "مستفيد محتمل داخل الحد (20 مليونًا)"],
    [fmt(L.tolerance_band_count), "داخل هامش السماح (20–24 مليونًا)"],
    [fmt(L.aggregate_simplified_tax_egp) + " ج", "حصيلة مبسطة سنوية متوقعة داخل المحاكاة (توضيحية)"],
    [fmt(L.avg_tax_per_eligible_egp) + " ج", "متوسط الضريبة الاسترشادية لكل مستفيد"],
    [fmt(F.near_threshold_count), "مشروع في نطاق 18–24 مليونًا (منطقة قرار حسّاسة)"],
  ];
  $("#dash-kpis").innerHTML = kpis.map(k => `<div class="kpi"><div class="v">${k[0]}</div><div class="k">${k[1]}</div></div>`).join("");
  const maxB = Math.max(...L.by_bracket.map(b => b.count));
  $("#dash-brackets").innerHTML = L.by_bracket.map(b =>
    `<div class="bar-row"><span>${esc(b.label)} (${b.rate_pct}%)</span>
      <div class="bar"><i style="width:${(100 * b.count / maxB).toFixed(1)}%"></i></div>
      <strong>${fmt(b.count)}</strong></div>`).join("");
  $("#dash-sectors").innerHTML = `<table><tr><th>القطاع</th><th>العدد</th><th>المستفيدون</th><th>نسبة الأهلية</th></tr>` +
    Object.entries(L.by_sector).map(([s, v]) => `<tr><td>${esc(s)}</td><td>${fmt(v.count)}</td><td>${fmt(v.eligible)}</td><td>${v.eligible_pct}%</td></tr>`).join("") + "</table>";
  $("#dash-friction").innerHTML = [
    ["", F.with_unfiled_pct + "%", "لديهم إقرارات سابقة غير مقدمة — جمهور حملات التوعية بقانون 5 قبل انتهاء مهله (انتهت في 12/8/2025)"],
    ["", F.with_dispute_pct + "%", "لديهم منازعات غير محسومة — المسار المتاح لهم اليوم هو إنهاء المنازعات بموجب القانون 152 لسنة 2026 حتى 31/12/2026"],
    ["", F.near_threshold_90_110_pct + "%", "في نطاق 18–24 مليونًا — يحتاجون إرشاد نمو مبكر قبل الخروج من النظام المبسط"],
  ].map(c => `<article class="law-card"><h3>${c[0]} ${c[1]}</h3><p>${esc(c[2])}</p></article>`).join("");
  renderTopQ();
}


/* ------------------------------------------------ مسار التعديل (مرآة المحرك) */
let AMENDMENTS = [];

function cloneLaws() { return JSON.parse(JSON.stringify(LAWS)); }

function resolvePath(laws, lawId, path) {
  const node0 = lawById.call({ laws }, lawId) || null;
  let node = (laws.laws || laws).find(l => l.id === lawId);
  const parts = path.replace(/\[(\d+)\]/g, ".$1").split(".");
  for (let i = 0; i < parts.length - 1; i++) {
    const k = /^\d+$/.test(parts[i]) ? Number(parts[i]) : parts[i];
    node = node[k];
  }
  const last = parts[parts.length - 1];
  return [node, /^\d+$/.test(last) ? Number(last) : last];
}

function applyAmendments(laws, amendments, asOf) {
  const amended = JSON.parse(JSON.stringify(laws));
  const log = [];
  amendments.forEach(amd => {
    const effective = amd.effective || "";
    const entry = { id: amd.id, title: amd.title, effective, gazette: amd.gazette,
                    hypothetical: !!amd.hypothetical, changes: [] };
    if (asOf && effective > asOf) {
      entry.status = "pending"; entry.reason = "لم يسري بعد — تاريخ السريان " + effective;
      log.push(entry); return;
    }
    let rejected = false;
    (amd.changes || []).forEach(ch => {
      const [holder, key] = resolvePath(amended, ch.law, ch.path);
      if (holder[key] !== ch.from) {
        rejected = true;
        entry.changes.push({ path: ch.law + "." + ch.path, status: "rejected",
                             detail: "القيمة الحالية " + holder[key] + " لا تساوي from=" + ch.from });
        return;
      }
      holder[key] = ch.to;
      entry.changes.push({ path: ch.law + "." + ch.path, status: "applied", detail: ch.from + " → " + ch.to });
    });
    entry.status = rejected ? "rejected" : "applied";
    entry.reason = rejected ? "رُفض: النص الحالي لا يطابق القيمة المرجعية" : "طُبّق في " + effective;
    log.push(entry);
  });
  amended._meta = amended._meta || {};
  amended._meta.amendments_log = log;
  return amended;
}

/* دوال الحساب أعلاه تعتمد على LAWS العام؛ هذه نسخة تقبل قانونًا بديلًا */
function simplifiedTaxIn(laws, turnover, toleranceUsed) {
  const sys = (laws.laws.find(l => l.id === "law6_2025")).simplified_system;
  const cap = sys.turnover_cap_egp, tol = sys.tolerance_cap_egp;
  const law = laws.laws.find(l => l.id === "law6_2025");
  const base = { turnover: turnover, cap_egp: cap, tolerance_cap_egp: tol, citation: law.title };
  if (turnover <= cap) {
    const b = findBracket(turnover, sys.brackets);
    return Object.assign(base, { status: "eligible", eligible: true, bracket_label: b.label,
      rate_pct: b.rate_pct, tax_egp: Math.round(turnover * b.rate_pct) / 100, article: b.article || "م10" });
  }
  if (turnover <= tol && !toleranceUsed) {
    const rate = sys.brackets[sys.brackets.length - 1].rate_pct;
    return Object.assign(base, { status: "tolerance", eligible: true, rate_pct: rate,
      tax_egp: Math.round(turnover * rate) / 100, article: "م10 فقرة أخيرة" });
  }
  return Object.assign(base, { status: "ineligible", eligible: false, article: "م10 فقرة أخيرة",
    reason: "خارج النظام المبسط في هذه النسخة من القانون" });
}

function renderAmendments() {
  if (!AMENDMENTS.length) { $("#amd-cards").innerHTML = "<p class=\"cite\">لا توجد تعديلات معروضة.</p>"; return; }
  $("#amd-json").textContent = JSON.stringify(AMENDMENTS[0], null, 1);

  const scenarios = [
    ["2026-12-31", "قبل سريان أي تعديل (اليوم)"],
    ["2027-08-01", "بعد سريان تعديل نسبة الشريحة الأولى"],
    ["2028-06-01", "بعد سريان تعديل الحد أيضًا"],
  ];
  $("#amd-cards").innerHTML = scenarios.map(([asOf, label]) => {
    const am = applyAmendments(LAWS, AMENDMENTS, asOf);
    const small = simplifiedTaxIn(am, 400000, false);
    const big = simplifiedTaxIn(am, 26000000, false);
    const capNow = am.laws.find(l => l.id === "law6_2025").simplified_system.turnover_cap_egp;
    const rateNow = am.laws.find(l => l.id === "law6_2025").simplified_system.brackets[0].rate_pct;
    return `<div class="cmp"><h3>${esc(label)}</h3>
      <div class="cite">تاريخ العرض: ${asOf}</div>
      نسبة الشريحة الأولى: <strong>${rateNow}%</strong> • حد النظام: <strong>${fmt(capNow)}</strong> جنيه<br>
      مواطن بحجم أعمال 400,000 جنيه: <strong>${small.eligible ? fmt(small.tax_egp) + " جنيه" : "خارج النظام"}</strong><br>
      مواطن بحجم أعمال 26,000,000 جنيه: <strong>${big.status === "tolerance" ? "داخل هامش السماح" : big.status === "eligible" ? "داخل الحد" : "خارج النظام"}</strong>
      <div class="cite">الحساب من النسخة المعدَّلة من data/laws.json — لا من كود مكتوب لهذا العرض.</div></div>`;
  }).join("");

  const am = applyAmendments(LAWS, AMENDMENTS, "2028-06-01");
  $("#amd-log").innerHTML = `<table>
    <tr><th>التعديل</th><th>تاريخ السريان</th><th>المرجع</th><th>الحالة</th><th>التفصيل</th></tr>
    ${am._meta.amendments_log.map(r => `<tr>
      <td>${esc(r.title)}${r.hypothetical ? ' <span class="art">افتراضي</span>' : ""}</td>
      <td>${esc(r.effective)}</td><td>${esc(r.gazette)}</td>
      <td>${r.status === "applied" ? "طُبّق" : r.status === "pending" ? "لم يسِر بعد" : "رُفض"}</td>
      <td class="cite">${esc(r.reason)}${r.changes.map(c => "<br>" + esc(c.path) + ": " + esc(c.detail)).join("")}</td></tr>`).join("")}</table>
    <p class="cite">السجل الثالث مثال مقصود لسجل بُني على قيمة مرجعية لا تطابق النص الحالي — المنصة ترفضه ولا تُطبّقه، وهذا ما يمنع تعديلًا أن يُبنى على قيمة انتهت.</p>`;

  const turnoverForUser = (LAST_PROFILE && LAST_PROFILE.turnover) || 400000;
  const before = simplifiedTaxIn(LAWS_BASE, turnoverForUser, false);
  const after = USER_RECORDS.length
    ? simplifiedTaxIn(LAWS, turnoverForUser, false)
    : simplifiedTaxIn(applyAmendments(LAWS_BASE, AMENDMENTS, "2028-06-01"), turnoverForUser, false);
  const afterLabel = USER_RECORDS.length ? "الجواب بسجلاتك اليدوية" : "الجواب بعد التعديل الافتراضي";
  const afterNote = USER_RECORDS.length
    ? esc(after.article) + " — نسخة معدَّلة بمُدخلاتك، ليست النص الرسمي"
    : esc(after.article) + " — نفس المدخل، جواب مختلف، بلا سطر كود جديد";
  $("#amd-citizen").innerHTML = `<div class="cliff-compare">
    <div class="cmp"><h3>جواب اليوم</h3>حجم أعمال ${fmt(turnoverForUser)} جنيه<br>
      النسبة: <strong>${before.rate_pct}%</strong><br>الضريبة: <strong>${fmt(before.tax_egp)} جنيه</strong>
      <div class="cite">${esc(before.article)}</div></div>
    <div class="cmp over"><h3>${afterLabel}</h3>حجم أعمال ${fmt(turnoverForUser)} جنيه<br>
      النسبة: <strong>${after.rate_pct}%</strong><br>الضريبة: <strong>${fmt(after.tax_egp)} جنيه</strong>
      <div class="cite">${afterNote}</div></div>
  </div>
  <p class="cite">الفرق: ${fmt(after.tax_egp - before.tax_egp)} جنيه سنويًا على هذا الحجم. لم يُعدَّل أي ملف برمجي — تعديل بيانات واحد فقط.</p>`;
  renderUserRecords();
}

/* ------------------------------------------ النتائج المقاسة */
function renderAnalysis() {
  if (!ANALYSIS) {
    $("#an-kpis").innerHTML = "<p>تعذر تحميل analysis.json — شغّل: <code dir='ltr'>python3 analysis.py</code></p>";
    return;
  }
  const A = ANALYSIS;
  $("#an-meta").textContent = `تاريخ القياس: ${A.generated_at} • الجهاز: ${A.machine.platform} • Python ${A.machine.python} • نوى المعالج: ${A.machine.cpu_count} — إعادة القياس بأمر واحد: python3 analysis.py`;

  $("#an-kpis").innerHTML = [
    [fmt(A.tests.total), "اختبار آلي، منها " + fmt(A.tests.passed) + " ناجح و" + fmt(A.tests.failed) + " فاشل"],
    [fmt(A.boundaries.length), "حد قانوني مطابق للحساب اليدوي"],
    [fmt(A.sweep.points), "نقطة فحص على مسح الحدود"],
    [A.perf.engine_median_us.toFixed(1) + " ميكروثانية", "وسيط زمن حساب ضريبة واحدة"],
    [A.perf.population_seconds.toFixed(2) + " ثانية", "لحساب مجتمع " + fmt(A.perf.population_n) + " ممول"],
  ].map(k => `<div class="kpi"><div class="v">${k[0]}</div><div class="k">${k[1]}</div></div>`).join("");

  $("#an-tests").innerHTML = `<div class="finding small">
      ${A.tests.passed} من ${A.tests.total} اختبارًا نجحت في ${A.tests.duration_s.toFixed(3)} ثانية.
      تغطي: حدود المادة 10، وهامش السماح 20%، والاستبعادات (م4)، ومهل قانون 5، وتماسك ملف القانون، ومسح كود المصدر، وحتمية المجتمع الاصطناعي.
      <div class="cite">أمر إعادة التشغيل: <code dir="ltr">python3 -m unittest test_engine -v</code></div></div>
    <details><summary>قائمة الاختبارات</summary><ul>${A.tests.names.map(n => `<li><code dir="ltr">${esc(n)}</code></li>`).join("")}</ul></details>`;

  $("#an-boundaries").innerHTML = `<table>
    <tr><th>حجم الأعمال (جنيه)</th><th>النسبة المتوقعة</th><th>النسبة المحسوبة</th><th>الضريبة المتوقعة (جنيه)</th><th>الضريبة المحسوبة (جنيه)</th><th>المرجع</th><th>النتيجة</th></tr>
    ${A.boundaries.map(b => `<tr><td>${fmt(b.turnover)}</td><td>${b.expected_rate === null ? "خارج" : b.expected_rate + "%"}</td>
      <td>${b.actual_rate === null ? "خارج" : b.actual_rate + "%"}</td>
      <td>${b.expected_tax === null ? "—" : fmt(b.expected_tax)}</td><td>${b.actual_tax === null ? "—" : fmt(b.actual_tax)}</td>
      <td class="art">${esc(b.article || "")}</td><td>${b.ok ? "مطابق" : "مخالف"}</td></tr>`).join("")}</table>`;

  $("#an-sweep").innerHTML = `<div class="finding small">
      مسح ${fmt(A.sweep.points)} نقطة من 0 إلى ${fmt(A.sweep.max_turnover)} جنيه بخطوة ${fmt(A.sweep.step)} جنيه:
      ${fmt(A.sweep.mismatches)} خطأ في مطابقة الشريحة، و${fmt(A.sweep.monotonic_violations)} مخالفة لتصاعد الضريبة،
      وأكبر قفزة بين نقطتين متجاورتين ${fmt(A.sweep.max_jump_egp)} جنيه عند ${fmt(A.sweep.max_jump_at)} جنيه
      (وهي قفزة طبيعية لأن النسبة تتغير من شريحة لأخرى، وليست خطأً).
      <div class="cite">الغرض: التأكد من عدم وجود «حافة هبوط» غير مقصودة في الحساب نفسه.</div></div>`;

  $("#an-source").innerHTML = `<div class="finding small">
      ${A.source_scan.hits.length === 0
        ? "لا توجد نسبة من نسب الشرائح مكتوبة داخل كود المحرك أو الواجهة."
        : "وُجدت نسب مكتوبة: " + A.source_scan.hits.map(esc).join(" • ")}
      <div class="cite">الملفات الممسوحة: ${A.source_scan.files.map(f => `<code dir="ltr">${esc(f)}</code>`).join(" ")} — النسب المبحوث عنها: ${A.source_scan.patterns.join("، ")}</div></div>`;

  $("#an-perf").innerHTML = `<table>
      <tr><th>القياس</th><th>القيمة</th><th>ما يقيسه</th></tr>
      <tr><td>وسيط زمن حساب ضريبة واحدة</td><td>${A.perf.engine_median_us.toFixed(2)} ميكروثانية</td><td>${fmt(A.perf.calls)} نداء على المحرك</td></tr>
      <tr><td>المئين 95</td><td>${A.perf.engine_p95_us.toFixed(2)} ميكروثانية</td><td>أسوأ 5% من النداءات</td></tr>
      <tr><td>المتوسط</td><td>${A.perf.engine_mean_us.toFixed(2)} ميكروثانية</td><td>—</td></tr>
      <tr><td>حساب مجتمع كامل</td><td>${A.perf.population_seconds.toFixed(2)} ثانية</td><td>${fmt(A.perf.population_n)} ممول مع تصنيف الشرائح والقطاعات</td></tr>
      <tr><td>حجم المنصة كاملة</td><td>${fmt(A.perf.total_kb)} كيلوبايت</td><td>كل الملفات، بما فيها البيانات والواجهة</td></tr>
    </table>`;

  const EX = (A.perf && A.perf.exclusion_impact) ? A.perf.exclusion_impact : null;
  $("#an-exclusion").innerHTML = EX ? `<div class="finding small">
      في مجتمع ${fmt(A.perf.population_n)} ممولًا اصطناعيًا، ${fmt(EX.excluded_count)} حالة (${EX.excluded_pct}%) تُستبعد بالمادة 4،
      ومنها <strong>${fmt(EX.excluded_within_cap_count)}</strong> حالة حجم أعمالها داخل الحد — أي أن المنصة لولا فحص المادة 4
      لقالت لها خطأً إنها مؤهلة. هذا رقم محسوب لا ادعاء: أعِد تشغيل <code dir="ltr">python3 analysis.py</code> لتراه يتكرر بنفس البذرة.
      <div class="cite">${esc(EX.note)}</div></div>` : "";

  const SV = A.savings;
  $("#an-savings").innerHTML = SV ? `<table>
      <tr><th>دقائق البحث اليدوي لكل استعلام</th><th>استعلامات شهريًا</th><th>ساعات شهريًا</th><th>ساعات سنويًا</th></tr>
      ${SV.scenarios.map(x => `<tr${x.minutes_per_lookup === 10 && x.cases_per_month === 200 ? ' class="hl"' : ""}>
        <td>${x.minutes_per_lookup}</td><td>${fmt(x.cases_per_month)}</td>
        <td>${x.hours_per_month}</td><td>${x.hours_per_year}</td></tr>`).join("")}</table>
      <p class="cite">الصف المظلل هو السيناريو الأساسي: ${SV.baseline.hours_per_year} ساعة سنويًا مقابل ${SV.maintenance_hours_per_year} ساعات صيانة
      (${SV.ratio} ضعفًا). ${esc(SV.assumption_note)}</p>` : "";

  $("#an-verify").innerHTML = `<p class="cite">كل صف: القيمة كما تظهر في المنصة، والنص الذي تحكمها، ورابط المصدر الرسمي. آخر مراجعة ${LAWS._meta.last_review}.</p>
    <table><tr><th>#</th><th>القيمة في المنصة</th><th>الحكم القانوني</th><th>المصدر</th></tr>
    ${A.verify.map((v, i) => `<tr><td>${i + 1}</td><td>${esc(v.claim)}</td><td>${esc(v.article)}</td>
      <td><a href="${esc(v.source_url)}" target="_blank" rel="noopener" dir="ltr">${esc(v.source_label || v.source_url)}</a></td></tr>`).join("")}</table>`;
}

/* ------------------------------------ الجدوى والاقتصاديات */
function renderFeasibility() {
  const A = ANALYSIS || { perf: { engine_median_us: 0, total_kb: 0 }, tests: { total: 0, passed: 0 }, economics: {} };
  const E = A.economics || {};

  $("#feas-users").innerHTML = [
    ["1", "صاحب مشروع صغير", "يعرف نِسبته وضريبته ومستنداته في دقيقة، دون محاسب ودون قراءة قانون."],
    ["2", "محاسب المأمورية", "يجيب المواطن من نص مُرمّز لا من الذاكرة، وكل رقم أمامه مادته."],
    ["3", "مشرّع أو باحث", "يرى أثر أي تعديل على النسب قبل إقراره: يغيّر رقمًا في ملف، وتظهر النتيجة على المجتمع الاصطناعي فورًا."],
  ].map(c => `<article class="law-card"><h3>${c[0]} ${esc(c[1])}</h3><p>${esc(c[2])}</p></article>`).join("");

  $("#feas-savings").innerHTML = `<table>
    <tr><th>البند</th><th>الرقم</th><th>مقاس أم مفترض</th></tr>
    <tr><td>زمن حساب الحالة داخل المنصة</td><td>${A.perf.engine_median_us.toFixed(0)} ميكروثانية</td><td>مقاس (${fmt(A.perf.calls)} نداء)</td></tr>
    <tr><td>زمن الوصول للحكم مع مرجعه</td><td>أقل من ثانية على جهاز عادي</td><td>مقاس يدويًا على هذا الجهاز</td></tr>
    <tr><td>زمن البحث اليدوي عن النص والحكم</td><td>${E.manual_lookup_minutes || 10} دقائق (افتراض)</td><td>مفترض — يُقاس في التجربة الميدانية</td></tr>
    <tr><td>التوفير لكل استعلام</td><td>${E.manual_lookup_minutes || 10} دقائق ناقص ثانية ≈ ${(E.manual_lookup_minutes || 10)} دقائق</td><td>محسوب من الافتراض أعلاه</td></tr>
    <tr><td>توفير ${E.cases_per_month || 200} استعلام شهريًا لمكتب واحد</td><td>${E.saved_hours_per_month || "—"} ساعة عمل</td><td>محسوب، مبني على الافتراض</td></tr>
  </table>
  <p class="cite">نكتب الافتراض بجانب الرقم لأن أي ورقم آخر سيكون تخمينًا مقنعًا. الرقم الوحيد المؤكد هو زمن الآلة.</p>`;

  $("#feas-cost").innerHTML = `<table>
    <tr><th>البند</th><th>التكلفة</th><th>السبب</th></tr>
    <tr><td>استضافة</td><td>0 جنيه</td><td>ملف واحد يعمل من الجهاز بلا خادم؛ ولو استُضيف فاستضافة ساكنة مجانية تكفي</td></tr>
    <tr><td>خدمات مدفوعة أو واجهات ذكاء اصطناعي</td><td>0 جنيه</td><td>لا يوجد أي نداء خارجي: المحرك بايثون قياسي والواجهة جافاسكربت عادي</td></tr>
    <tr><td>قاعدة بيانات</td><td>0 جنيه</td><td>البيانات ملفات JSON تُقرأ في الذاكرة</td></tr>
    <tr><td>صيانة قانونية</td><td>ساعة لكل تعديل تشريعي</td><td>تعديل ملف واحد ثم تشغيل الاختبارات</td></tr>
    <tr><td>جهاز المستخدم</td><td>هاتف أو حاسب عادي</td><td>المنصة كاملة ${fmt(A.perf.total_kb)} كيلوبايت</td></tr>
  </table>`;

  $("#feas-unit").innerHTML = `<table>
    <tr><th>السيناريو</th><th>الحساب</th><th>التكلفة لكل 1000 استعلام</th></tr>
    <tr><td>تشغيل محلي (المستخدم على جهازه)</td><td>لا خادم</td><td>0 جنيه</td></tr>
    <tr><td>خادم صغير بـ${E.vps_egp_per_month || 300} جنيه شهريًا</td>
      <td>بافتراض ${E.req_per_second || 100} طلبًا في الثانية ⇒ ${fmt(E.queries_per_month || 0)} طلبًا شهريًا</td>
      <td>${E.cost_per_1k_egp !== undefined ? E.cost_per_1k_egp : "—"} جنيه (أقل من مليم)</td></tr>
  </table>
  <p class="cite">لا نستخدم زمن المحرك (${A.perf.engine_median_us.toFixed(1)} ميكروثانية) لحساب سعر الخادم، لأنه زمن حساب لا زمن خدمة صفحة. الافتراض 100 طلب في الثانية على خادم مشترك.</p>`;

  $("#feas-pilot").innerHTML = `<ol class="steps">
    <li>اختيار مأمورية واحدة و20 ممولًا متطوعًا لمدة أسبوعين.</li>
    <li>قياس زمن الوصول للحكم الصحيح قبل المنصة وبعدها بساعة توقيت، لا بانطباع.</li>
    <li>تسجيل نسبة الإجابات التي احتاجت تصحيحًا من موظف (هدفنا: أقل من 10%).</li>
    <li>تسجيل عدد الحالات التي أشارت المنصة فيها إلى استبعاد قانوني لم يكن الممول يعرفه (م4).</li>
    <li>نشر الأرقام كما هي، بما فيها السيئ، في تقرير التجربة.</li>
  </ol>`;

  $("#feas-risks").innerHTML = `<ul class="docs">
    <li><strong>خطأ قانوني:</strong> نخفضه بمرجع لكل رقم واختبارات آلية، ولا نلغيه: التنبيه أن المخرجات استرشادية وليست فتوى، والمرجع النهائي المأمورية.</li>
    <li><strong>تغيّر القانون:</strong> حزمة 2026 عدّلت قوانين أخرى في نفس المجال؛ المنصة تضع تاريخ مراجعة ظاهرًا، وأي تعديل مستقبلي يُدخل بتعديل ملف البيانات وإعادة الاختبارات.</li>
    <li><strong>الاعتماد على المجتمع الاصطناعي:</strong> أرقامه ليست إحصاءات رسمية، ولا نستخدمها في أي قرار؛ وظيفتها اختبار المحرك واستعراض الأثر.</li>
    <li><strong>الخصوصية:</strong> لا نجمع أي بيانات؛ المدخلات تبقى في المتصفح ولا تُرسل إلى أي خادم.</li>
  </ul>`;
}

/* ================================================================
   بيانات المستخدم: تحقق من المدخلات، سجلات تعديل يدوية، سيناريوهات محفوظة.
   كل المنطق الحسّاس في userdata.js (وحدها المختبرة)؛ هنا الوصل بالواجهة فقط.
   ================================================================ */
const USER_KEYS = { records: "taxforge_user_records", scenarios: "taxforge_scenarios" };
const TODAY_ISO = new Date().toISOString().slice(0, 10);
let LAWS_BASE = null;      // النسخة المرفقة كما استُلمت — مرجع «امسح بياناتي»
let USER_RECORDS = [];     // سجلات تعديل كتبها المستخدم بيده
let SCENARIOS = [];        // سيناريوهات محفوظة
let LAST_PROFILE = null;   // آخر مدخلات مواطن، لعرض أثر التعديل عليها
const U = () => window.TF_USER;

function storageGet(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch (e) { return fallback; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
}
function saveUserState() {
  const a = storageSet(USER_KEYS.records, USER_RECORDS);
  const b = storageSet(USER_KEYS.scenarios, SCENARIOS);
  return a && b;
}
function applyUserRecords() {
  LAWS = USER_RECORDS.length
    ? U().applyAll(LAWS_BASE, USER_RECORDS, TODAY_ISO).laws
    : JSON.parse(JSON.stringify(LAWS_BASE));
}
function userBanner() {
  if (!USER_RECORDS.length) return "";
  return `<div class="banner-user"><strong>نسخة معدَّلة بمُدخلاتك:</strong> تعمل المنصة الآن على القانون المرفق بعد
    ${USER_RECORDS.length} سجل تعديل كتبته أنت. هذه ليست النص الرسمي — تبويب «بياناتي» يعيد البيانات الأصلية بضغطة.</div>`;
}
function validateTurnoverField(inputId, errId, focus) {
  const input = $("#" + inputId), err = $("#" + errId);
  const res = U().validateTurnover(input.value);
  err.textContent = res.ok ? "" : res.error;
  input.classList.toggle("invalid", !res.ok);
  if (!res.ok && focus) input.focus();
  return res;
}
["w", "c"].forEach(pref => {
  const input = $("#" + pref + "-turnover");
  input.addEventListener("blur", () => { if (input.value.trim() !== "") validateTurnoverField(pref + "-turnover", pref + "-turnover-err", false); });
  input.addEventListener("input", () => { if (!input.classList.contains("invalid")) return; validateTurnoverField(pref + "-turnover", pref + "-turnover-err", false); });
});

/* ------------------------------------------------ كتالوج الحقول القابلة للتعديل */
function fieldCatalog() {
  const sys = LAWS_BASE.laws.find(l => l.id === "law6_2025").simplified_system;
  const out = [];
  sys.brackets.forEach((b, i) => out.push({
    law: "law6_2025", path: "simplified_system.brackets." + i + ".rate_pct",
    label: "نسبة الشريحة " + (i + 1) + " — " + b.label, kind: "rate"
  }));
  out.push({ law: "law6_2025", path: "simplified_system.turnover_cap_egp", label: "حد حجم الأعمال للنظام المبسط", kind: "money" });
  out.push({ law: "law6_2025", path: "simplified_system.tolerance_cap_egp", label: "حد هامش السماح", kind: "money" });
  return out;
}
function currentValueOf(lawId, path) {
  try { const spot = U().resolvePath(LAWS, lawId, path); return spot[0][spot[1]]; }
  catch (e) { return null; }
}
function fillAmendmentForm() {
  const lawsWithFields = ["law6_2025"];
  $("#a-instrument").innerHTML = LAWS_BASE.laws.filter(l => lawsWithFields.includes(l.id))
    .map(l => `<option value="${esc(l.id)}">${esc(l.short)} — ${esc(l.title)}</option>`).join("");
  const catalog = fieldCatalog();
  $("#a-path").innerHTML = catalog.map(f => `<option value="${esc(f.path)}">${esc(f.label)}</option>`).join("");
  refreshAmendmentCurrent();
}
function refreshAmendmentCurrent() {
  const path = $("#a-path").value;
  const cur = currentValueOf("law6_2025", path);
  const isRate = U().fieldKind(path) === "rate";
  $("#a-from").value = cur === null ? "" : String(cur);
  $("#a-current-hint").textContent = cur === null ? "" :
    "النص الحالي في المنصة: " + cur + (isRate ? "%" : " جنيه");
}

/* ------------------------------------------------ سجل التعديل اليدوي */
function clearAmendmentErrors() {
  ["instrument", "path", "article", "gazette", "effective", "from", "to"].forEach(f => {
    const el = $("#a-" + f + "-err"); if (el) el.textContent = "";
    const inp = $("#a-" + f); if (inp) inp.classList.remove("invalid");
  });
}
function showAmendmentErrors(errors) {
  errors.forEach(e => {
    const el = $("#a-" + e.field + "-err");
    if (el) el.textContent = e.message;
    const inp = $("#a-" + e.field);
    if (inp) inp.classList.add("invalid");
  });
  const first = errors[0] && $("#a-" + errors[0].field);
  if (first) first.focus();
}
function amendmentRecordFromForm() {
  return {
    instrument: $("#a-instrument").value,
    article: $("#a-article").value,
    gazette: $("#a-gazette").value,
    effective: $("#a-effective").value,
    changes: [{
      law: $("#a-instrument").value,
      path: $("#a-path").value,
      from: $("#a-from").value,
      to: $("#a-to").value
    }]
  };
}
$("#a-path").addEventListener("change", refreshAmendmentCurrent);
$("#amd-form").addEventListener("submit", e => {
  e.preventDefault();
  clearAmendmentErrors();
  $("#a-warnings").innerHTML = "";
  const raw = amendmentRecordFromForm();
  const check = U().validateRecord(raw, LAWS, TODAY_ISO);
  if (!check.ok) {
    showAmendmentErrors(check.errors);
    $("#a-warnings").innerHTML = `<div class="finding small">لم يُضف السجل. صحّح ما هو مكتوب بجانب الحقل ثم أعد المحاولة.</div>`;
    return;
  }
  const rec = U().buildRecord(Object.assign({ id: "user-" + Date.now().toString(36) }, raw), LAWS);
  USER_RECORDS.push(rec);
  saveUserState();
  applyUserRecords();
  renderAll();
  const entry = (LAWS._meta.amendments_log || []).filter(r => r.id === rec.id)[0] || {};
  const statusAr = { applied: "طُبّق", pending: "لم يسِر بعد", rejected: "رُفض" }[entry.status] || "—";
  const turnover = (LAST_PROFILE && LAST_PROFILE.turnover) || 400000;
  const before = simplifiedTaxIn(LAWS_BASE, turnover, false);
  const after = simplifiedTaxIn(LAWS, turnover, false);
  const effect = (before.eligible && after.eligible && before.tax_egp !== after.tax_egp)
    ? `على حجم أعمال ${fmt(turnover)} جنيه: الضريبة كانت <strong>${fmt(before.tax_egp)} جنيه</strong> بنسبة ${before.rate_pct}%، وصارت <strong>${fmt(after.tax_egp)} جنيه</strong> بنسبة ${after.rate_pct}%.`
    : `على حجم أعمال ${fmt(turnover)} جنيه: لا تغيّر في الضريبة الاسترشادية بهذا السجل (${before.rate_pct}% ← ${after.rate_pct}%).`;
  $("#a-warnings").innerHTML = `<div class="finding small">
    <strong>سجل «${esc(rec.title)}» — ${statusAr}.</strong> <span class="badge-user">مُدخل من المستخدم — ليس رسميًا</span><br>
    ${esc(entry.reason || "")}<br>${effect}
    ${check.warnings.map(w => "<br>" + esc(w)).join("")}
    <br><span class="cite">محفوظ على جهازك فقط. احذفه من الجدول أدناه، أو امسح كل بياناتك من تبويب «بياناتي».</span></div>`;
  $("#a-to").value = "";
  $("#a-article").value = "";
  $("#a-gazette").value = "";
});

function renderUserRecords() {
  const box = $("#amd-user-log");
  if (!box) return;
  if (!USER_RECORDS.length) {
    box.innerHTML = `<p class="cite">لم تُضف سجلًا بيدك بعد. أضف واحدًا من النموذج أعلاه لترى القانون يتغيّر وجواب المواطن يتبعه.</p>`;
    return;
  }
  const applied = U().applyAll(LAWS_BASE, USER_RECORDS, TODAY_ISO);
  const statusAr = { applied: "طُبّق", pending: "لم يسِر بعد", rejected: "رُفض" };
  box.innerHTML = `<div class="banner-user">${USER_RECORDS.length} سجل تعديل مُدخل من المستخدم — محفوظ في متصفحك، ومُعلَّم بهذه الصفة في كل مكان.</div>
    <table><tr><th>سجلّك</th><th>السريان</th><th>المرجع</th><th>الحالة</th><th>التفصيل</th><th></th></tr>
    ${applied.log.map((r, i) => `<tr>
      <td>${esc(r.title)} <span class="badge-user">مُدخل من المستخدم</span></td>
      <td>${esc(r.effective)}</td>
      <td class="cite">${esc(r.gazette)}<br>${esc(r.article)}</td>
      <td>${statusAr[r.status] || esc(r.status)}</td>
      <td class="cite">${esc(r.reason)}${r.changes.map(c => "<br>" + esc(c.path) + ": " + esc(c.detail)).join("")}</td>
      <td><button class="small-btn danger" data-del="${esc(USER_RECORDS[i].id)}">احذف</button></td></tr>`).join("")}
    </table>`;
  box.querySelectorAll("[data-del]").forEach(btn => {
    btn.onclick = () => {
      USER_RECORDS = USER_RECORDS.filter(r => r.id !== btn.dataset.del);
      saveUserState(); applyUserRecords(); renderAll();
    };
  });
}

/* ------------------------------------------------ تبويب «بياناتي» */
function scenarioTax(sc) {
  const laws = U().applyAll(LAWS_BASE, sc.records || [], TODAY_ISO).laws;
  return simplifiedTaxIn(laws, sc.inputs.turnover, !!sc.inputs.tolerance_used);
}
function renderMyData() {
  const list = $("#s-list");
  if (!SCENARIOS.length) {
    list.innerHTML = `<p class="cite">لا سيناريوهات محفوظة بعد. اكتب حجم أعمالك في «محفظة المواطن»، ثم احفظ الحالة هنا باسم تختاره.</p>`;
  } else {
    list.innerHTML = `<table><tr><th>الاسم</th><th>حُفظ في</th><th>حجم الأعمال</th><th>سجلات</th><th>الضريبة الاسترشادية</th><th></th></tr>
      ${SCENARIOS.map((s, i) => {
        const t = scenarioTax(s);
        return `<tr><td>${esc(s.name)}</td><td class="cite">${esc(s.created_at || "")}</td>
          <td>${fmt(s.inputs.turnover)}</td><td>${(s.records || []).length}</td>
          <td>${t.eligible ? fmt(t.tax_egp) + " ج (" + t.rate_pct + "%)" : "خارج النظام المبسط"}</td>
          <td><button class="small-btn" data-load="${i}">حمّله</button>
              <button class="small-btn danger" data-delscn="${i}">احذف</button></td></tr>`;
      }).join("")}</table>`;
    list.querySelectorAll("[data-load]").forEach(btn => {
      btn.onclick = () => loadScenario(Number(btn.dataset.load));
    });
    list.querySelectorAll("[data-delscn]").forEach(btn => {
      btn.onclick = () => {
        SCENARIOS.splice(Number(btn.dataset.delscn), 1);
        saveUserState(); renderMyData();
        $("#s-io-msg").innerHTML = `<div class="finding small">حُذف السيناريو من هذا المتصفح.</div>`;
      };
    });
  }
  const opts = SCENARIOS.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join("");
  $("#s-cmp-a").innerHTML = opts || `<option value="">—</option>`;
  $("#s-cmp-b").innerHTML = opts || `<option value="">—</option>`;
  if (SCENARIOS.length > 1) $("#s-cmp-b").selectedIndex = 1;
}
function loadScenario(i) {
  const sc = SCENARIOS[i];
  if (!sc) return;
  LAST_PROFILE = Object.assign({}, sc.inputs);
  USER_RECORDS = JSON.parse(JSON.stringify(sc.records || []));
  saveUserState(); applyUserRecords(); renderAll();
  $("#w-turnover").value = sc.inputs.turnover;
  $("#w-dispute").checked = !!sc.inputs.has_dispute;
  $("#w-unfiled").checked = !!sc.inputs.has_unfiled;
  $("#w-consulting").checked = !!sc.inputs.consulting_single_client;
  $("#w-splitting").checked = !!sc.inputs.activity_splitting;
  $("#w-tolerance").checked = !!sc.inputs.tolerance_used;
  if (sc.inputs.sector) $("#w-sector").value = sc.inputs.sector;
  renderWalletResult(LAST_PROFILE);
  location.hash = "tab=wallet";
  showTab("wallet");
}
$("#scn-form").addEventListener("submit", e => {
  e.preventDefault();
  $("#s-name-err").textContent = "";
  const made = U().makeScenario($("#s-name").value, currentInputs(), USER_RECORDS);
  if (!made.ok) { $("#s-name-err").textContent = made.error; $("#s-name").focus(); return; }
  SCENARIOS.push(made.scenario);
  saveUserState();
  $("#s-name").value = "";
  renderMyData();
  $("#s-saved").innerHTML = `<div class="finding small">حُفظ «${esc(made.scenario.name)}» على جهازك: حجم أعمال ${fmt(made.scenario.inputs.turnover)} جنيه، و${(made.scenario.records || []).length} سجل تعديل.</div>`;
});
$("#s-cmp-go").addEventListener("click", () => {
  const a = SCENARIOS[Number($("#s-cmp-a").value)], b = SCENARIOS[Number($("#s-cmp-b").value)];
  const box = $("#s-compare");
  if (!a || !b) { box.innerHTML = `<div class="field-err">احفظ سيناريوهين على الأقل لتقارنهما.</div>`; return; }
  const ta = scenarioTax(a), tb = scenarioTax(b);
  const rows = U().diffScenarios(a, b);
  const show = v => (v === true ? "نعم" : v === false ? "لا" : fmt(v));
  box.innerHTML = `<table><tr><th>البند</th><th>${esc(a.name)}</th><th>${esc(b.name)}</th></tr>
    ${rows.map(r => `<tr class="${r.changed ? "row-diff" : ""}"><td>${esc(r.label)}</td><td>${show(r.a)}</td><td>${show(r.b)}</td></tr>`).join("")}
    <tr><td>الضريبة الاسترشادية</td><td>${ta.eligible ? fmt(ta.tax_egp) + " ج (" + ta.rate_pct + "%)" : "خارج النظام"}</td>
        <td>${tb.eligible ? fmt(tb.tax_egp) + " ج (" + tb.rate_pct + "%)" : "خارج النظام"}</td></tr>
    <tr><td>الفرق</td><td colspan="2">${(ta.eligible && tb.eligible) ? fmt(tb.tax_egp - ta.tax_egp) + " جنيه" : "لا مقارنة رقمية — أحد السيناريوهين خارج النظام المبسط"}</td></tr>
    </table>
    <p class="cite">الصفوف المظللة هي ما يختلف بين السيناريوهين. كل رقم محسوب من نسخة القانون الخاصة بسيناريو، لا من قيمة ثابتة في الكود.</p>`;
});
$("#s-export").addEventListener("click", () => {
  const bundle = U().makeBundle(SCENARIOS, USER_RECORDS);
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "taxforge-scenarios-" + TODAY_ISO + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  $("#s-io-msg").innerHTML = `<div class="finding small">صُدّر ملف فيه ${SCENARIOS.length} سيناريو و${USER_RECORDS.length} سجل تعديل. الملف على جهازك، وأنت من ينقله.</div>`;
});
$("#s-import").addEventListener("change", ev => {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const res = U().parseBundle(String(reader.result));
    if (!res.ok) {
      $("#s-io-msg").innerHTML = `<div class="field-err">لم يُستورد الملف: ${esc(res.error)}</div>`;
      ev.target.value = "";
      return;
    }
    res.scenarios.forEach(s => SCENARIOS.push(s));
    if (res.kind === "collection") {
      res.records.forEach(r => { if (!USER_RECORDS.some(x => x.id === r.id)) USER_RECORDS.push(r); });
    }
    saveUserState(); applyUserRecords(); renderAll();
    $("#s-io-msg").innerHTML = `<div class="finding small">استُورد ${res.scenarios.length} سيناريو${res.kind === "collection" ? " و" + res.records.length + " سجل تعديل" : ""} من الملف. كل شيء ما زال على جهازك.</div>`;
    ev.target.value = "";
  };
  reader.readAsText(file);
});
$("#s-reset").addEventListener("click", () => {
  try {
    localStorage.removeItem(USER_KEYS.records);
    localStorage.removeItem(USER_KEYS.scenarios);
  } catch (e) { /* المتصفح يمنع التخزين — لا شيء لمسحه */ }
  USER_RECORDS = []; SCENARIOS = []; LAST_PROFILE = null;
  LAWS = JSON.parse(JSON.stringify(LAWS_BASE));
  ["w-turnover", "c-turnover"].forEach(id => { const el = $("#" + id); if (el) { el.value = ""; el.classList.remove("invalid"); } });
  $("#w-turnover-err").textContent = ""; $("#c-turnover-err").textContent = "";
  $("#wallet-result").innerHTML = ""; $("#check-result").innerHTML = "";
  $("#s-saved").innerHTML = ""; $("#s-compare").innerHTML = "";
  renderAll();
  $("#s-reset-msg").innerHTML = `<div class="finding small">مُسحت بياناتك من هذا المتصفح، والمنصة تعمل الآن على البيانات الأصلية المرفقة.</div>`;
});
function currentInputs() {
  return {
    turnover: (LAST_PROFILE && LAST_PROFILE.turnover) || (U().validateTurnover($("#w-turnover").value).ok
      ? U().validateTurnover($("#w-turnover").value).value : U().DEFAULTS.turnover),
    sector: $("#w-sector").value || "",
    has_dispute: $("#w-dispute").checked,
    has_unfiled: $("#w-unfiled").checked,
    consulting_single_client: $("#w-consulting").checked,
    activity_splitting: $("#w-splitting").checked,
    tolerance_used: $("#w-tolerance").checked
  };
}

/* ------------------------------------------------ إعادة رسم كل ما يعتمد على القانون */
function renderAssistantUserNote() {
  const box = $("#assistant-user-note");
  if (!box) return;
  box.innerHTML = USER_RECORDS.length
    ? `<div class="banner-user">المساعد يجيب من <strong>النص الرسمي المرفق</strong> وحده؛ سجلاتك اليدوية لا تغيّر إجاباته.
       لأثرها على الحساب، انظر تبويب «مسار التعديل» وتبويب «بياناتي».</div>`
    : "";
}
function renderAll() {
  renderLaws();
  renderCliff();
  renderDashboard();
  renderAmendments();
  renderMyData();
  renderAssistantUserNote();
  fillAmendmentForm();
  if (LAST_PROFILE) renderWalletResult(LAST_PROFILE);
}

/* --------------------------------------------------------- الإقلاع */
function hashParams() {
  const out = {};
  (location.hash || "").replace(/^#/, "").split("&").forEach(kv => {
    const i = kv.indexOf("=");
    if (i > 0) out[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
  });
  return out;
}

/* روابط عميقة للعرض والتوثيق: #tab=wallet&turnover=1500000 أو #tab=assistant&ask=... */
function applyDeepLink() {
  const p = hashParams();
  if (p.turnover && $("#tab-wallet").classList.contains("active")) {
    $("#w-turnover").value = p.turnover;
    $("#w-dispute").checked = p.dispute === "1";
    $("#w-unfiled").checked = p.unfiled === "1";
    $("#w-consulting").checked = p.consulting === "1";
    $("#w-splitting").checked = p.splitting === "1";
    $("#w-tolerance").checked = p.tolerance === "1";
    $("#wallet-form").requestSubmit();
  }
  if (p.turnover && $("#tab-checklist").classList.contains("active")) {
    $("#c-turnover").value = p.turnover;
    $("#c-dispute").checked = p.dispute === "1";
    $("#c-unfiled").checked = p.unfiled === "1";
    $("#c-consulting").checked = p.consulting === "1";
    $("#c-splitting").checked = p.splitting === "1";
    $("#check-form").requestSubmit();
  }
  if (p.margin) { $("#margin-slider").value = p.margin; }
  if (p.ask) {
    p.ask.split("|").filter(Boolean).forEach(q => askAssistant(q));
    if (p.top === "1") $("#chat").scrollTop = 0;
  }
  if (p.hero) {
    $("#hero-input").value = p.hero;
    askAssistant(p.hero, { hero: true, echo: false });
  }
  if (p.scroll) { window.scrollTo(0, parseInt(p.scroll, 10) || 0); }
  /* لقطات العرض والتوثيق: سجل تعديل يدوي مثال + سيناريو محفوظ */
  if (p.addrecord === "1") {
    fillAmendmentForm();
    const catalog = fieldCatalog();
    $("#a-path").value = catalog[0].path;
    refreshAmendmentCurrent();
    $("#a-article").value = "م10";
    $("#a-gazette").value = "مثال للعرض — ليس نصًا منشورًا (العدد والتاريخ يكتبهما المستخدم)";
    $("#a-effective").value = TODAY_ISO;
    $("#a-to").value = "0.6";
    $("#amd-form").requestSubmit();
  }
  if (p.addscenario === "1") {
    const made = U().makeScenario("مثال: نشاط 1,500,000 بعد التعديل", currentInputs(), USER_RECORDS);
    if (made.ok) { SCENARIOS.push(made.scenario); saveUserState(); renderMyData(); }
  }
}

function initHero() {
  const form = $("#hero-form");
  if (!form) return;
  const examples = [
    "عندي محل صغير، بدفع ضريبة كام وإمتى أقدّم الإقرار؟",
    "حجم أعمالي مليون ونص، الضريبة عليّ كام؟",
    "إيه المستندات والسجلات اللي لازم أمسكها؟",
    "عديت العشرين مليون، أعمل إيه؟"
  ];
  $("#hero-chips").innerHTML = examples.map(e => `<button type="button" data-q="${esc(e)}">${esc(e)}</button>`).join("");
  $("#hero-chips").querySelectorAll("button").forEach(b => {
    b.addEventListener("click", () => {
      $("#hero-input").value = b.dataset.q;
      askAssistant(b.dataset.q, { hero: true, echo: false });
    });
  });
  form.addEventListener("submit", e => {
    e.preventDefault();
    const q = $("#hero-input").value.trim();
    if (!q) { $("#hero-input").focus(); return; }
    askAssistant(q, { hero: true, echo: false });
    $("#hero-answer").scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}

function boot(data) {
  LAWS_BASE = JSON.parse(JSON.stringify(data.laws));
  LAWS = data.laws; KB = data.kb; SYNTH = data.synth; ANALYSIS = data.analysis;
  LAWTEXT = data.lawtext || null;
  if (window.TF_ASST) ASST = window.TF_ASST.create({ laws: LAWS, kb: KB, lawtext: LAWTEXT || { instruments: [] } });
  AMENDMENTS = (data.amendments && data.amendments.amendments) ? data.amendments.amendments : [];
  USER_RECORDS = storageGet(USER_KEYS.records, []);
  SCENARIOS = storageGet(USER_KEYS.scenarios, []);
  if (!Array.isArray(USER_RECORDS)) USER_RECORDS = [];
  if (!Array.isArray(SCENARIOS)) SCENARIOS = [];
  applyUserRecords();
  renderAnalysis(); renderFeasibility();
  renderAll();
  $("#chat").innerHTML = `<div class="msg bot">أهلًا بك في مساعد TAXFORGE. اسألني بلغتك عن ضريبتك: كم، وإمتى، وإيه الورق. أجيب من نصوص القوانين المخزّنة (38 مادة) ومع كل إجابة رقم المادة ومصدرها، وإن نقصت معلومة أسألك سؤالًا قصيرًا.
    <span class="cite">لا أطلب أي بيانات شخصية، وإجاباتي استرشادية غير ملزمة.</span></div>`;
  renderSuggestions((KB.entries || []).slice(0, 3).map(e => e.title));
  initHero();
  showTab(tabFromHash());
  applyDeepLink();
}

/* النسخة أحادية الملف: البيانات والمنطق مضمّنان معًا، فلا fetch ولا خادم ولا شبكة. */
boot(window.__TAXFORGE_DATA__);
