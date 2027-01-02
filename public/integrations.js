(() => {
  const $ = id => document.getElementById(id);
  const panel = document.createElement("details");
  panel.id = "difyOpenWebUIPanel";
  panel.className = "media-panel";
  panel.innerHTML = [
    "<summary>الوكلاء وسير العمل · Dify وOpen WebUI</summary>",
    "<p class='muted'>تُنفّذ طلبات Dify من الخادم بمفاتيح محفوظة في Render. لا تُعرض مفاتيح التكامل داخل المتصفح.</p>",
    "<div class='controls'><button type='button' id='difyRefresh'>فحص التكاملات</button><span id='difyStatus' role='status' aria-live='polite'>افتح هذا القسم ثم افحص حالة التكاملات.</span></div>",
    "<p id='openWebUIState' class='muted'>Open WebUI غير مربوط بعد.</p>",
    "<p><a id='openWebUILink' class='hidden' target='_blank' rel='noopener noreferrer'>فتح Open WebUI ↗</a></p>",
    "<form id='difyChatForm' class='media-panel'>",
    "<h3>محادثة Dify</h3>",
    "<label>رسالتك<input id='difyQuery' maxlength='12000' required placeholder='اكتب سؤالك إلى تطبيق Dify المنشور'></label>",
    "<div class='controls'><button id='difyChatSubmit' type='submit'>إرسال إلى Dify</button><button id='difyNewConversation' type='button'>محادثة جديدة</button></div>",
    "</form>",
    "<form id='difyWorkflowForm' class='media-panel'>",
    "<h3>تشغيل Workflow</h3>",
    "<label>مدخلات JSON<textarea id='difyInputs' rows='5' maxlength='16000'>{}</textarea></label>",
    "<button id='difyWorkflowSubmit' type='submit'>تشغيل سير العمل</button>",
    "</form>",
    "<section id='hubspotPanel' class='media-panel'>",
    "<h3>HubSpot CRM · قراءة فقط</h3>",
    "<p id='hubspotStatus' class='muted' role='status'>يتم التحقق من إعداد HubSpot…</p>",
    "<form id='hubspotSearchForm'>",
    "<div class='controls'><label>نوع السجل<select id='hubspotObject'><option value='contacts'>جهات الاتصال</option><option value='companies'>الشركات</option><option value='deals'>الصفقات</option><option value='tickets'>تذاكر الدعم</option></select></label>",
    "<label>بحث نصي<input id='hubspotQuery' maxlength='200' placeholder='اسم أو بريد أو شركة أو صفقة'></label></div>",
    "<button id='hubspotSearchButton' type='submit'>بحث في HubSpot</button>",
    "</form>",
    "<div id='hubspotResults' class='chat-log' aria-live='polite'></div>",
    "</section>",
    "<pre id='difyResult' class='message hidden' aria-live='polite'></pre>"
  ].join("");

  const workspace = document.querySelector(".workspace");
  const chatLog = $("chatLog");
  if (!workspace || !chatLog) return;
  workspace.insertBefore(panel, chatLog);

  let conversationId = "";
  let isBusy = false;

  function getToken() {
    return sessionStorage.getItem("omnimind_token") || "";
  }

  async function api(path, options = {}) {
    const token = getToken();
    if (!token) throw new Error("سجّل الدخول إلى Omnimind أولاً.");
    const headers = { ...(options.headers || {}), Authorization: "Bearer " + token };
    const response = await fetch(path, { ...options, headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذّر إكمال طلب التكامل.");
    return data;
  }

  function showResult(value) {
    const target = $("difyResult");
    target.textContent = typeof value === "string" ? value : JSON.stringify(value, null, 2);
    target.classList.remove("hidden");
  }

  function setBusy(value) {
    isBusy = value;
    $("difyChatSubmit").disabled = value;
    $("difyWorkflowSubmit").disabled = value;
    $("difyRefresh").disabled = value;
  }

  async function refreshIntegrations() {
    $("difyStatus").textContent = "جارٍ التحقق من إعدادات التكامل…";
    $("openWebUIState").textContent = "جارٍ التحقق من إعداد Open WebUI…";
    try {
      const response = await api("/api/integrations");
      const entries = response.integrations || [];
      const dify = entries.find(entry => entry.id === "dify");
      const openWebUI = entries.find(entry => entry.id === "open-webui");
      const hubspot = entries.find(entry => entry.id === "hubspot");

      if (!dify || (!dify.chatConfigured && !dify.workflowConfigured)) {
        $("difyStatus").textContent = "Dify غير مهيأ: اضبط DIFY_API_BASE_URL ومفتاح التطبيق المطلوب في Render.";
      } else {
        const tasks = [];
        if (dify.chatConfigured) tasks.push(api("/api/dify/info?app=chat").then(r => ({ app: "محادثة", info: r.info })));
        if (dify.workflowConfigured) tasks.push(api("/api/dify/info?app=workflow").then(r => ({ app: "سير العمل", info: r.info })));
        const results = await Promise.allSettled(tasks);
        const succeeded = results.filter(result => result.status === "fulfilled").map(result => result.value);
        const failed = results.filter(result => result.status === "rejected");
        $("difyStatus").textContent = succeeded.length
          ? "Dify متصل: " + succeeded.map(item => item.app + " — " + item.info.name).join("، ") + (failed.length ? "؛ تعذر فحص تطبيق آخر." : "")
          : "مفاتيح Dify موجودة لكن فحص API لم ينجح. راجع عنوان الخدمة ومفاتيح التطبيق.";
      }

      $("hubspotStatus").textContent = hubspot?.configured
        ? "HubSpot مهيأ على الخادم. البحث متاح للقراءة فقط؛ لا يتم إنشاء أو تعديل أو حذف سجلات."
        : "HubSpot غير مهيأ: أضف HUBSPOT_ACCESS_TOKEN إلى أسرار Render مع صلاحيات قراءة CRM فقط.";

      if (openWebUI && openWebUI.publicUrl) {
        const link = $("openWebUILink");
        link.href = openWebUI.publicUrl;
        link.classList.remove("hidden");
        $("openWebUIState").textContent = "عنوان Open WebUI مهيأ. سيفتح في تبويب مستقل؛ تسجيل الدخول منفصل. تنبيه: الخدمة الحالية على Render Free بملفات مؤقتة؛ لا تحفظ فيها بيانات مهمة قبل إعداد تخزين دائم.";
      } else {
        $("openWebUILink").classList.add("hidden");
        $("openWebUIState").textContent = "Open WebUI غير مهيأ: أضف OPEN_WEBUI_PUBLIC_URL بعد نشر الخدمة.";
      }
    } catch (error) {
      $("difyStatus").textContent = error.message;
      $("openWebUIState").textContent = "يلزم تسجيل الدخول وفحص إعدادات التكامل.";
    }
  }

  $("difyRefresh").addEventListener("click", refreshIntegrations);

  $("hubspotSearchForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = $("hubspotSearchButton");
    const root = $("hubspotResults");
    button.disabled = true;
    root.replaceChildren();
    $("hubspotStatus").textContent = "جارٍ البحث في HubSpot…";
    try {
      const type = $("hubspotObject").value;
      const params = new URLSearchParams({ q: $("hubspotQuery").value.trim(), limit: "15" });
      const result = await api("/api/hubspot/search/" + encodeURIComponent(type) + "?" + params.toString());
      $("hubspotStatus").textContent = "عُثر على " + result.total + " سجل؛ المعروض " + result.results.length + ".";
      for (const record of result.results) {
        const card = document.createElement("article");
        card.className = "message";
        const heading = document.createElement("strong");
        const props = record.properties || {};
        heading.textContent = props.firstname || props.name || props.dealname || props.subject || props.email || ("سجل #" + record.id);
        if (props.lastname) heading.textContent += " " + props.lastname;
        const details = document.createElement("p");
        details.textContent = Object.entries(props).map(([key, value]) => key + ": " + value).join(" · ");
        card.append(heading, details);
        if (record.url) {
          const link = document.createElement("a");
          link.href = record.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "فتح السجل في HubSpot";
          card.append(link);
        }
        root.append(card);
      }
      if (!result.results.length) root.textContent = "لم يتم العثور على سجلات مطابقة.";
    } catch (error) {
      $("hubspotStatus").textContent = error.message;
      root.textContent = "تعذر جلب سجلات HubSpot.";
    } finally {
      button.disabled = false;
    }
  });
  $("difyNewConversation").addEventListener("click", () => {
    conversationId = "";
    showResult("بدأت محادثة Dify جديدة.");
  });

  $("difyChatForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (isBusy) return;
    const query = $("difyQuery").value.trim();
    if (!query) return;
    setBusy(true);
    try {
      const response = await api("/api/dify/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, conversationId, inputs: {} })
      });
      conversationId = response.conversation_id || conversationId;
      showResult(response.answer || "أعاد تطبيق Dify استجابة فارغة.");
      $("difyQuery").value = "";
      $("difyStatus").textContent = "اكتملت المحادثة عبر Dify.";
    } catch (error) {
      showResult("تعذر تشغيل Dify: " + error.message);
    } finally {
      setBusy(false);
    }
  });

  $("difyWorkflowForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (isBusy) return;
    let inputs;
    try {
      inputs = JSON.parse($("difyInputs").value || "{}");
      if (!inputs || typeof inputs !== "object" || Array.isArray(inputs)) throw new Error("يجب أن تكون المدخلات كائن JSON.");
    } catch (error) {
      showResult("مدخلات غير صالحة: " + error.message);
      return;
    }
    setBusy(true);
    try {
      const response = await api("/api/dify/workflows/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputs })
      });
      showResult(response);
      $("difyStatus").textContent = "انتهى Workflow بالحالة: " + response.status;
    } catch (error) {
      showResult("تعذر تشغيل Workflow: " + error.message);
    } finally {
      setBusy(false);
    }
  });

  panel.addEventListener("toggle", () => {
    if (panel.open) refreshIntegrations();
  });
})();
