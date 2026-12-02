const MODEL_NAME = "openrouter/free";
const STORAGE_KEY = "akash_study_portal_api_key";

let apiKey = "";
let studyImages = [];
let answerImages = [];
let selectedModes = new Set();
let storedWritingQuestions = [];
let score = 0;
let totalQuestions = 0;
let answeredCount = 0;

window.addEventListener("DOMContentLoaded", () => {
  const savedKey = localStorage.getItem(STORAGE_KEY);
  if (savedKey) {
    document.getElementById("apiKeyInput").value = savedKey;
  }

  document.addEventListener("click", (e) => {
    const dropdown = document.getElementById("menuDropdown");
    const toggleBtn = document.getElementById("menuToggleBtn");
    if (!dropdown.classList.contains("hidden") && !dropdown.contains(e.target) && e.target !== toggleBtn) {
      dropdown.classList.add("hidden");
    }
  });
});

function toggleMenu(e) {
  e.stopPropagation();
  document.getElementById("menuDropdown").classList.toggle("hidden");
}

function openApiPageFromMenu() {
  document.getElementById("menuDropdown").classList.add("hidden");
  document.getElementById("uploadPage").classList.add("hidden");
  document.getElementById("modeStep").classList.add("hidden");
  document.getElementById("mcqSection").classList.add("hidden");
  document.getElementById("writingSection").classList.add("hidden");
  document.getElementById("apiPage").classList.remove("hidden");
}

function clearSavedKeyFromMenu() {
  document.getElementById("menuDropdown").classList.add("hidden");
  localStorage.removeItem(STORAGE_KEY);
  document.getElementById("apiKeyInput").value = "";
  apiKey = "";
  alert("সংরক্ষিত API Key মুছে ফেলা হয়েছে।");
}

function submitApiKey() {
  const val = document.getElementById("apiKeyInput").value.trim();
  if (!val) {
    alert("দয়া করে আগে আপনার API Key দিন।");
    return;
  }
  apiKey = val;
  localStorage.setItem(STORAGE_KEY, val);

  document.getElementById("apiPage").classList.add("hidden");
  document.getElementById("uploadPage").classList.remove("hidden");
  if (studyImages.length > 0) {
    document.getElementById("modeStep").classList.remove("hidden");
  }
}

function compressToDataUrl(file, maxWidth = 1280, quality = 0.82) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleStudyFiles() {
  const files = Array.from(document.getElementById("studyFileInput").files);
  const preview = document.getElementById("studyPreview");
  preview.innerHTML = "";
  studyImages = [];

  for (const file of files) {
    const dataUrl = await compressToDataUrl(file);
    studyImages.push(dataUrl);
    const img = document.createElement("img");
    img.src = dataUrl;
    preview.appendChild(img);
  }

  if (studyImages.length > 0) {
    document.getElementById("modeStep").classList.remove("hidden");
  } else {
    document.getElementById("modeStep").classList.add("hidden");
  }
}

async function handleAnswerFiles() {
  const files = Array.from(document.getElementById("answerFileInput").files);
  const preview = document.getElementById("answerPreview");
  preview.innerHTML = "";
  answerImages = [];

  for (const file of files) {
    const dataUrl = await compressToDataUrl(file, 1400, 0.85);
    answerImages.push(dataUrl);
    const img = document.createElement("img");
    img.src = dataUrl;
    preview.appendChild(img);
  }
}

function toggleMode(mode) {
  if (selectedModes.has(mode)) {
    selectedModes.delete(mode);
  } else {
    selectedModes.add(mode);
  }
  updateModeUI();
}

function updateModeUI() {
  const mcqActive = selectedModes.has("mcq");
  const writingActive = selectedModes.has("writing");

  document.getElementById("cardMcq").classList.toggle("active", mcqActive);
  document.getElementById("checkMcq").innerText = mcqActive ? "সিলেক্টেড ✓" : "বাছাই করুন";

  document.getElementById("cardWriting").classList.toggle("active", writingActive);
  document.getElementById("checkWriting").innerText = writingActive ? "সিলেক্টেড ✓" : "বাছাই করুন";
}

function parseJsonSafe(text) {
  const cleaned = text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
  return JSON.parse(cleaned);
}

async function callAI(systemInstruction, promptText, imageUrls = [], retries = 2) {
  const contentParts = [
    { type: "text", text: promptText },
    ...imageUrls.map((url) => ({
      type: "image_url",
      image_url: { url }
    }))
  ];

  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch("[https://openrouter.ai/api/v1/chat/completions](https://openrouter.ai/api/v1/chat/completions)", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
        "HTTP-Referer": window.location.origin,
        "X-Title": "Akash Mahmud Smart AI Study Portal"
      },
      body: JSON.stringify({
        model: MODEL_NAME,
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: contentParts }
        ]
      })
    });

    const data = await res.json();
    if (res.ok) {
      const raw = data.choices?.[0]?.message?.content;
      if (!raw) throw new Error("মডেল থেকে কোনো উত্তর পাওয়া যায়নি");
      return parseJsonSafe(raw);
    }

    const isTemporary = res.status === 429 || res.status === 503 || /high demand|rate limit|temporarily/i.test(data.error?.message || "");
    if (isTemporary && attempt < retries) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }

    throw new Error(data.error?.message || "API কল করতে সমস্যা হয়েছে");
  }
}

async function generateSelectedModes() {
  if (studyImages.length === 0) {
    alert("আগে স্টাডি পেজের ছবি আপলোড করুন।");
    return;
  }
  if (selectedModes.size === 0) {
    alert("দয়া করে অন্তত একটি অপশন (MCQ বা Writing অথবা উভয়টি) সিলেক্ট করুন।");
    return;
  }

  const btn = document.getElementById("generateBtn");
  const loader = document.getElementById("loadingBox");
  btn.disabled = true;
  loader.classList.remove("hidden");
  loader.innerText = "ছবিগুলো বিশ্লেষণ করে গুরুত্বপূর্ণ প্রশ্ন তৈরি করা হচ্ছে...";

  try {
    if (selectedModes.has("mcq")) {
      loader.innerText = "গুরুত্বপূর্ণ এমসিকিউ তৈরি করা হচ্ছে...";
      const mcqData = await callAI(
        "You are an expert Bangladeshi teacher. Analyze the uploaded study pages and generate as many high-importance MCQs as the content genuinely requires (no fixed count—focus on key facts, definitions, concepts, and exam-worthy points). Write all questions, options, and explanations in clear Bengali. Return strictly valid JSON.",
        'Generate all important MCQs from these study images in Bengali. JSON format: {"mcqs": [{"question": "", "options": ["", "", "", ""], "correctIndex": 0, "explanation": ""}]}',
        studyImages
      );
      renderMcqs(mcqData.mcqs || []);
    }

    if (selectedModes.has("writing")) {
      loader.innerText = "রচনামূলক প্রশ্ন তৈরি করা হচ্ছে...";
      const writingData = await callAI(
        "You are an expert examiner. Read the study images carefully and create important short and descriptive writing questions in Bengali with suggested marks and key evaluation points. Return strictly valid JSON.",
        'Create important Bengali writing questions from these study pages. JSON format: {"questions": [{"qNo": 1, "question": "", "marks": 5, "keyPoints": ""}]}',
        studyImages
      );
      storedWritingQuestions = writingData.questions || [];
      renderWritingQuestions(storedWritingQuestions);
    }

    loader.innerText = "প্রশ্ন সফলভাবে তৈরি হয়েছে!";
  } catch (err) {
    loader.innerText = "ত্রুটি: " + err.message;
  } finally {
    btn.disabled = false;
  }
}

function renderMcqs(mcqs) {
  const sec = document.getElementById("mcqSection");
  const container = document.getElementById("mcqContainer");
  sec.classList.remove("hidden");
  container.innerHTML = "";
  score = 0;
  answeredCount = 0;
  totalQuestions = mcqs.length;
  updateScore();

  mcqs.forEach((q, idx) => {
    const card = document.createElement("div");
    card.className = "mcq-card";

    const title = document.createElement("div");
    title.innerHTML = `<strong>${idx + 1}. ${q.question}</strong>`;
    card.appendChild(title);

    const exp = document.createElement("div");
    exp.className = "explain";
    exp.innerText = "ব্যাখ্যা: " + (q.explanation || "");

    q.options.forEach((opt, oIdx) => {
      const b = document.createElement("button");
      b.className = "opt-btn";
      b.innerText = opt;
      b.onclick = () => {
        if (card.dataset.done) return;
        card.dataset.done = "1";
        answeredCount++;
        const btns = card.querySelectorAll(".opt-btn");
        if (oIdx === q.correctIndex) {
          b.classList.add("correct");
          score++;
        } else {
          b.classList.add("wrong");
          btns[q.correctIndex]?.classList.add("correct");
        }
        exp.style.display = "block";
        updateScore();
      };
      card.appendChild(b);
    });

    card.appendChild(exp);
    container.appendChild(card);
  });
}

function updateScore() {
  document.getElementById("scoreBadge").innerText =
    `স্কোর: ${score} / ${totalQuestions} (উত্তর দিয়েছেন: ${answeredCount})`;
}

function renderWritingQuestions(questions) {
  const sec = document.getElementById("writingSection");
  const container = document.getElementById("writingQuestionsContainer");
  sec.classList.remove("hidden");
  container.innerHTML = questions.map(q => `
    <div class="mcq-card">
      <span class="badge">নম্বর: ${q.marks}</span>
      <div class="q-text"><strong>প্রশ্ন ${q.qNo}:</strong> ${q.question}</div>
    </div>
  `).join("");
}

async function gradeAnswerSheets() {
  if (storedWritingQuestions.length === 0) {
    alert("আগে রচনামূলক প্রশ্ন তৈরি করুন।");
    return;
  }
  if (answerImages.length === 0) {
    alert("দয়া করে খাতায় লেখা উত্তরের ছবি আপলোড করুন।");
    return;
  }

  const btn = document.getElementById("gradeBtn");
  const loader = document.getElementById("gradeLoading");
  btn.disabled = true;
  loader.classList.remove("hidden");

  try {
    const result = await callAI(
      "You are a helpful and fair Bengali teacher grading handwritten exam answers. Compare the student's handwritten answers against the saved questions and original study pages. Give marks per question, point out exact mistakes or missing points clearly in Bengali, and provide practical improvement suggestions in Bengali. Return strictly valid JSON.",
      `Saved Questions: ${JSON.stringify(storedWritingQuestions)}. First come the study reference images, then the student's handwritten answer images. Return JSON: {"totalObtained": 0, "totalFullMarks": 0, "items": [{"qNo": 1, "obtained": 0, "fullMarks": 5, "mistakes": "", "suggestion": ""}], "overallSuggestion": ""}`,
      [...studyImages, ...answerImages]
    );

    renderGradeResult(result);
  } catch (err) {
    document.getElementById("gradeResult").innerHTML =
      `<div class="status-msg">ত্রুটি: ${err.message}</div>`;
  } finally {
    btn.disabled = false;
    loader.classList.add("hidden");
  }
}

function renderGradeResult(data) {
  const box = document.getElementById("gradeResult");
  const rows = (data.items || []).map(item => `
    <div class="mcq-card">
      <span class="badge">প্রশ্ন ${item.qNo} — প্রাপ্ত নম্বর: ${item.obtained} / ${item.fullMarks}</span>
      <p class="mistake-text"><strong>ভুল ও ঘাটতি:</strong> ${item.mistakes}</p>
      <p class="suggestion-text"><strong>পরামর্শ:</strong> ${item.suggestion}</p>
    </div>
  `).join("");

  box.innerHTML = `
    <div class="result-panel">
      <h3 class="result-total">মোট প্রাপ্ত নম্বর: ${data.totalObtained} / ${data.totalFullMarks}</h3>
      ${rows}
      <p class="overall-text"><strong>সার্বিক পরামর্শ:</strong> ${data.overallSuggestion || ""}</p>
    </div>
  `;
}
