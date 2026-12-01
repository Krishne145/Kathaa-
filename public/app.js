const STORAGE_KEY = 'kathaa_saved_story_v1';

const LANG_LABELS = {
  english: 'English',
  hindi: 'हिन्दी (Hindi)',
  mixed: 'Hindi-English (Mixed)'
};

const EMPTY_MEMORY = () => ({
  characters: [],
  relationships: [],
  places: [],
  events: [],
  unansweredQuestions: []
});

const state = {
  aiConnected: false,
  aiProvider: null,
  mode: 'demo', // 'live' | 'demo'
  demoExamples: null,

  screen: 'welcome', // welcome | idea | confirm | uncertain_names | conflict | question | ready_draft | draft | suggest_change | review_change
  replyLanguage: 'english',
  questionIndex: 0, // 0: character, 1: setting, 2: conflict, 3: done
  currentQuestion: '',
  welcomeBackBanner: false,

  pendingInput: '',
  pendingSourceStep: 'idea', // idea | question | suggest_change
  confirmEditMode: false,

  pendingAnalysis: null,
  pendingNames: [],
  pendingConflicts: [],

  memory: EMPTY_MEMORY(),
  editingMemoryKey: null, // `${category}:${index}`
  editingMemoryValue: '',

  draft: '',
  draftWordCount: 0,
  draftNote: '',
  draftNeedsReview: false,
  proposedChange: null,

  isLoading: false,
  errorMessage: '',
  canRetry: false,
  retryFn: null,
  unclearMessage: '',
  showNoiseTip: false,

  saveMessage: '',
  confirmDeleteSaved: false,
  isSpeaking: false,
  voiceNotice: ''
};

// DOM references
const stageContent = document.getElementById('stageContent');
const modeBadge = document.getElementById('modeBadge');
const demoNoticeBanner = document.getElementById('demoNoticeBanner');
const memoryPanel = document.getElementById('memoryPanel');
const memoryListContainer = document.getElementById('memoryListContainer');
const memoryCountBadge = document.getElementById('memoryCountBadge');
const memoryDrawerToggle = document.getElementById('memoryDrawerToggle');
const closeMemoryBtn = document.getElementById('closeMemoryBtn');
const drawerBackdrop = document.getElementById('drawerBackdrop');
const memoryDraftFlag = document.getElementById('memoryDraftFlag');
const flagRefreshDraftBtn = document.getElementById('flagRefreshDraftBtn');
const homeLogoBtn = document.getElementById('homeLogoBtn');

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getSlotByIndex(idx) {
  if (idx === 0) return 'character';
  if (idx === 1) return 'setting';
  if (idx === 2) return 'conflict';
  return null;
}

function getSlotTitle(slot) {
  if (slot === 'character') return 'Question 1 of 3 · Character';
  if (slot === 'setting') return 'Question 2 of 3 · Setting';
  if (slot === 'conflict') return 'Question 3 of 3 · Conflict';
  return 'Story Details';
}

function countMemoryItems(memory = state.memory) {
  return (
    memory.characters.length +
    memory.relationships.length +
    memory.places.length +
    memory.events.length +
    memory.unansweredQuestions.length
  );
}

function loadSavedStory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persistStory() {
  const payload = {
    replyLanguage: state.replyLanguage,
    questionIndex: state.questionIndex,
    currentQuestion: state.currentQuestion,
    memory: state.memory,
    draft: state.draft,
    draftWordCount: state.draftWordCount,
    draftNote: state.draftNote,
    draftNeedsReview: state.draftNeedsReview,
    resumeScreen: state.draft
      ? 'draft'
      : state.questionIndex >= 3
      ? 'ready_draft'
      : state.questionIndex >= 0 && countMemoryItems() > 0
      ? 'question'
      : 'idea',
    savedAt: new Date().toISOString()
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  state.saveMessage = `Saved in this browser (${new Date(payload.savedAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  })}).`;
  render();
}

function deleteSavedStory() {
  localStorage.removeItem(STORAGE_KEY);
  state.confirmDeleteSaved = false;
  state.saveMessage = 'Saved story deleted from this browser.';
  if (state.screen !== 'welcome') {
    resetToWelcome();
  } else {
    render();
  }
}

function resetToWelcome() {
  stopSpeaking();
  state.screen = 'welcome';
  state.questionIndex = 0;
  state.currentQuestion = '';
  state.welcomeBackBanner = false;
  state.pendingInput = '';
  state.pendingAnalysis = null;
  state.pendingNames = [];
  state.pendingConflicts = [];
  state.memory = EMPTY_MEMORY();
  state.draft = '';
  state.draftWordCount = 0;
  state.draftNote = '';
  state.draftNeedsReview = false;
  state.proposedChange = null;
  state.errorMessage = '';
  state.canRetry = false;
  state.retryFn = null;
  state.unclearMessage = '';
  state.showNoiseTip = false;
  state.voiceNotice = '';
  render();
}

/* ---------------- Speech Synthesis ("Read aloud") ---------------- */
function stopSpeaking() {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  state.isSpeaking = false;
}

function pickSuitableVoice(voices, replyLanguage) {
  if (!voices || voices.length === 0) return null;
  if (replyLanguage === 'hindi') {
    return (
      voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ||
      null
    );
  }
  if (replyLanguage === 'mixed') {
    return (
      voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
      null
    );
  }
  return (
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
    null
  );
}

function speakText(text) {
  state.voiceNotice = '';
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    state.voiceNotice = 'Read aloud is not supported in this browser. You can read the text above.';
    render();
    return;
  }

  if (state.isSpeaking) {
    stopSpeaking();
    render();
    return;
  }

  const voices = window.speechSynthesis.getVoices();
  const suitableVoice = pickSuitableVoice(voices, state.replyLanguage);

  if (!suitableVoice) {
    state.voiceNotice = `No suitable voice is available in this browser for ${LANG_LABELS[state.replyLanguage]}. You can read the text above.`;
    render();
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = suitableVoice;
  utterance.lang = suitableVoice.lang;
  utterance.rate = 0.94;
  utterance.onend = () => {
    state.isSpeaking = false;
    render();
  };
  utterance.onerror = () => {
    state.isSpeaking = false;
    state.voiceNotice = 'Could not play audio on this device. You can read the text above.';
    render();
  };

  state.isSpeaking = true;
  window.speechSynthesis.speak(utterance);
  render();
}

/* ---------------- API Helpers ---------------- */
async function checkHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    state.aiConnected = Boolean(data.aiConnected);
    state.aiProvider = data.provider || null;
    state.demoExamples = data.demoExamples || null;
    state.mode = state.aiConnected ? 'live' : 'demo';
  } catch {
    state.aiConnected = false;
    state.mode = 'demo';
  }
  renderHeaderStatus();
  render();
}

async function callApi(endpoint, payload) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, mode: state.mode })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const err = new Error(data.error || 'Could not reach the AI service right now.');
    err.code = data.code || 'API_ERROR';
    throw err;
  }
  return data;
}

/* ---------------- Memory Mutations ---------------- */
function addUniqueFacts(facts) {
  if (!facts) return;
  const categories = ['characters', 'relationships', 'places', 'events', 'unansweredQuestions'];
  for (const cat of categories) {
    const incoming = Array.isArray(facts[cat]) ? facts[cat] : [];
    for (const item of incoming) {
      const cleaned = String(item || '').trim();
      if (cleaned && !state.memory[cat].includes(cleaned)) {
        state.memory[cat].push(cleaned);
      }
    }
  }
  if (state.draft) {
    state.draftNeedsReview = true;
  }
}

function replaceFact(category, oldFact, newFact) {
  const list = state.memory[category] || [];
  const idx = list.indexOf(oldFact);
  if (idx >= 0) {
    list[idx] = newFact;
  } else if (newFact && !list.includes(newFact)) {
    list.push(newFact);
  }
  if (state.draft) {
    state.draftNeedsReview = true;
  }
}

function applyNameCorrectionsInText(text, replacements) {
  let updated = text;
  for (const { original, corrected } of replacements) {
    if (original && corrected && original !== corrected) {
      const escaped = original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      updated = updated.replace(new RegExp(`\\b${escaped}\\b`, 'g'), corrected);
      if (updated === text) {
        updated = updated.replaceAll(original, corrected);
      }
    }
  }
  return updated;
}

/* ---------------- Flow Transitions ---------------- */
function handleInputSubmit(sourceStep) {
  const textarea = document.getElementById('storyInputBox');
  const raw = textarea ? textarea.value : state.pendingInput;
  state.pendingInput = raw;
  state.voiceNotice = '';
  state.unclearMessage = '';
  state.errorMessage = '';
  state.canRetry = false;

  if (!raw.trim()) {
    state.errorMessage = "I don't see any words yet. Please try again or type.";
    render();
    focusInputBox();
    return;
  }

  state.pendingSourceStep = sourceStep;
  state.confirmEditMode = false;
  state.screen = 'confirm';
  stopSpeaking();
  render();
}

async function confirmUseInput() {
  const confirmBox = document.getElementById('confirmEditableBox');
  if (confirmBox) {
    state.pendingInput = confirmBox.value;
  }

  if (!state.pendingInput.trim()) {
    state.errorMessage = "I don't see any words yet. Please try again or type.";
    render();
    return;
  }

  state.errorMessage = '';
  state.canRetry = false;
  state.unclearMessage = '';
  state.showNoiseTip = false;

  // If confirming a draft change request, go directly to propose correction
  if (state.pendingSourceStep === 'suggest_change') {
    await runProposeCorrection(state.pendingInput);
    return;
  }

  const stepKind = state.pendingSourceStep === 'idea' ? 'idea' : 'followup';
  const questionSlot = stepKind === 'followup' ? getSlotByIndex(state.questionIndex) : null;

  state.isLoading = true;
  render();

  try {
    const analysis = await callApi('/api/analyze-input', {
      text: state.pendingInput,
      stepKind,
      questionSlot,
      replyLanguage: state.replyLanguage,
      memory: state.memory
    });

    state.isLoading = false;

    if (analysis.isUnclear) {
      state.unclearMessage = analysis.unclearPrompt || "I'm not sure about this part. What did you mean?";
      state.showNoiseTip = true;
      state.confirmEditMode = true;
      render();
      return;
    }

    state.pendingAnalysis = analysis;

    if (Array.isArray(analysis.uncertainNames) && analysis.uncertainNames.length > 0) {
      state.pendingNames = analysis.uncertainNames.map((n) => ({
        original: n.name,
        corrected: n.name,
        reason: n.reason || 'Please check the spelling.'
      }));
      state.screen = 'uncertain_names';
      render();
      return;
    }

    if (Array.isArray(analysis.conflicts) && analysis.conflicts.length > 0) {
      state.pendingConflicts = analysis.conflicts;
      state.screen = 'conflict';
      render();
      return;
    }

    finalizeConfirmedAnalysis();
  } catch (err) {
    state.isLoading = false;
    state.errorMessage = err.message || 'Could not reach the AI service.';
    state.canRetry = true;
    state.retryFn = () => confirmUseInput();
    render();
  }
}

function finalizeNameConfirmation() {
  const inputs = document.querySelectorAll('[data-name-index]');
  const replacements = [];
  inputs.forEach((inputEl) => {
    const idx = Number(inputEl.getAttribute('data-name-index'));
    const orig = state.pendingNames[idx]?.original;
    const corrected = inputEl.value.trim() || orig;
    if (orig) {
      replacements.push({ original: orig, corrected });
    }
  });

  state.pendingInput = applyNameCorrectionsInText(state.pendingInput, replacements);
  if (state.pendingAnalysis?.extractedFacts) {
    const ef = state.pendingAnalysis.extractedFacts;
    for (const cat of ['characters', 'relationships', 'places', 'events', 'unansweredQuestions']) {
      if (Array.isArray(ef[cat])) {
        ef[cat] = ef[cat].map((item) => applyNameCorrectionsInText(item, replacements));
      }
    }
  }
  state.pendingNames = [];

  if (Array.isArray(state.pendingAnalysis?.conflicts) && state.pendingAnalysis.conflicts.length > 0) {
    state.pendingConflicts = state.pendingAnalysis.conflicts;
    state.screen = 'conflict';
    render();
    return;
  }

  finalizeConfirmedAnalysis();
}

function resolveConflict(choice) {
  const conflict = state.pendingConflicts[0];
  if (!conflict) {
    finalizeConfirmedAnalysis();
    return;
  }

  if (choice === 'keep_saved') {
    const ef = state.pendingAnalysis?.extractedFacts;
    if (ef) {
      for (const cat of ['characters', 'relationships', 'places', 'events', 'unansweredQuestions']) {
        if (Array.isArray(ef[cat])) {
          ef[cat] = ef[cat].filter((f) => f !== conflict.newFact);
        }
      }
    }
  } else if (choice === 'use_new') {
    replaceFact(conflict.category, conflict.existingFact, conflict.newFact);
  } else if (choice === 'keep_both') {
    addUniqueFacts({ [conflict.category]: [conflict.newFact] });
  }

  state.pendingConflicts.shift();
  if (state.pendingConflicts.length === 0) {
    finalizeConfirmedAnalysis();
  } else {
    render();
  }
}

function finalizeConfirmedAnalysis() {
  const analysis = state.pendingAnalysis;
  if (analysis?.extractedFacts) {
    addUniqueFacts(analysis.extractedFacts);
  }

  state.pendingAnalysis = null;
  state.pendingInput = '';
  state.welcomeBackBanner = false;

  if (state.pendingSourceStep === 'idea') {
    state.questionIndex = 0;
    state.currentQuestion = analysis?.nextQuestion || 'Who is the main person in this story?';
    state.screen = 'question';
  } else if (state.pendingSourceStep === 'question') {
    state.questionIndex += 1;
    if (state.questionIndex < 3) {
      state.currentQuestion = analysis?.nextQuestion || `Tell me more about the ${getSlotByIndex(state.questionIndex)}.`;
      state.screen = 'question';
    } else {
      state.currentQuestion = '';
      state.screen = 'ready_draft';
    }
  }

  render();
  focusInputBox();
}

async function handleSkipOrUnknown(isUnknown) {
  stopSpeaking();
  state.errorMessage = '';
  state.canRetry = false;
  state.voiceNotice = '';

  if (isUnknown && state.currentQuestion) {
    addUniqueFacts({ unansweredQuestions: [state.currentQuestion] });
  }

  state.pendingInput = '';
  const nextIdx = state.questionIndex + 1;

  if (nextIdx >= 3) {
    state.questionIndex = 3;
    state.currentQuestion = '';
    state.screen = 'ready_draft';
    render();
    return;
  }

  const nextSlot = getSlotByIndex(nextIdx);
  state.isLoading = true;
  render();

  try {
    const res = await callApi('/api/next-question', {
      slot: nextSlot,
      replyLanguage: state.replyLanguage,
      memory: state.memory
    });
    state.isLoading = false;
    state.questionIndex = nextIdx;
    state.currentQuestion = res.nextQuestion;
    state.screen = 'question';
    render();
    focusInputBox();
  } catch (err) {
    state.isLoading = false;
    state.errorMessage = err.message || 'Could not load the next question.';
    state.canRetry = true;
    state.retryFn = () => handleSkipOrUnknown(isUnknown);
    render();
  }
}

async function runGenerateDraft() {
  stopSpeaking();
  state.errorMessage = '';
  state.canRetry = false;
  state.isLoading = true;
  render();

  try {
    const res = await callApi('/api/generate-draft', {
      replyLanguage: state.replyLanguage,
      memory: state.memory
    });
    state.isLoading = false;
    state.draft = res.draft;
    state.draftWordCount = res.wordCount;
    state.draftNote = res.note || '';
    state.draftNeedsReview = false;
    state.screen = 'draft';
    render();
  } catch (err) {
    state.isLoading = false;
    state.errorMessage = err.message || 'Could not create the draft right now.';
    state.canRetry = true;
    state.retryFn = () => runGenerateDraft();
    render();
  }
}

async function runProposeCorrection(correctionRequest = '') {
  stopSpeaking();
  state.errorMessage = '';
  state.canRetry = false;
  state.isLoading = true;
  render();

  try {
    const res = await callApi('/api/propose-correction', {
      replyLanguage: state.replyLanguage,
      currentDraft: state.draft,
      memory: state.memory,
      correctionRequest
    });
    state.isLoading = false;
    state.proposedChange = {
      proposedDraft: res.proposedDraft,
      wordCount: res.wordCount,
      changeSummary: res.changeSummary
    };
    state.screen = 'review_change';
    render();
  } catch (err) {
    state.isLoading = false;
    state.errorMessage = err.message || 'Could not propose a draft update right now.';
    state.canRetry = true;
    state.retryFn = () => runProposeCorrection(correctionRequest);
    render();
  }
}

async function continueSavedStory() {
  const saved = loadSavedStory();
  if (!saved) return;

  stopSpeaking();
  state.replyLanguage = saved.replyLanguage || 'english';
  state.memory = saved.memory || EMPTY_MEMORY();
  state.questionIndex = Number.isInteger(saved.questionIndex) ? saved.questionIndex : 0;
  state.currentQuestion = saved.currentQuestion || '';
  state.draft = saved.draft || '';
  state.draftWordCount = saved.draftWordCount || 0;
  state.draftNote = saved.draftNote || '';
  state.draftNeedsReview = Boolean(saved.draftNeedsReview);
  state.welcomeBackBanner = true;
  state.pendingInput = '';
  state.errorMessage = '';
  state.saveMessage = '';

  if (state.draft) {
    state.screen = 'draft';
    render();
    return;
  }

  if (state.questionIndex >= 3) {
    state.screen = 'ready_draft';
    render();
    return;
  }

  // Ensure next question uses saved facts
  const slot = getSlotByIndex(state.questionIndex) || 'character';
  state.isLoading = true;
  state.screen = 'question';
  render();

  try {
    const res = await callApi('/api/next-question', {
      slot,
      replyLanguage: state.replyLanguage,
      memory: state.memory
    });
    state.isLoading = false;
    state.currentQuestion = res.nextQuestion;
    render();
    focusInputBox();
  } catch {
    state.isLoading = false;
    if (!state.currentQuestion) {
      state.currentQuestion = `Using what you shared so far, tell me more about the ${slot}.`;
    }
    render();
    focusInputBox();
  }
}

/* ---------------- Rendering ---------------- */
function renderHeaderStatus() {
  if (state.mode === 'live' && state.aiConnected) {
    modeBadge.className = 'mode-badge mode-badge--live';
    modeBadge.textContent = `Live AI connected`;
    demoNoticeBanner.classList.add('hidden');
  } else {
    modeBadge.className = 'mode-badge mode-badge--demo';
    modeBadge.textContent = 'Scripted demo (not live AI)';
    demoNoticeBanner.classList.remove('hidden');
  }
}

function renderSpeakRow(textToSpeak) {
  const btnLabel = state.isSpeaking ? '⏹ Stop reading' : '🔊 Read aloud';
  const activeClass = state.isSpeaking ? 'btn-speak--active' : '';
  return `
    <div class="speak-row">
      <button id="readAloudBtn" class="btn-speak ${activeClass}" type="button" data-speak-text="${escapeHtml(textToSpeak)}">
        ${btnLabel}
      </button>
      ${state.voiceNotice ? `<span class="voice-status-msg" role="status">${escapeHtml(state.voiceNotice)}</span>` : ''}
    </div>
  `;
}

function renderDictationBox({ id, label, placeholder, value, exampleText }) {
  return `
    <div class="dictation-box-wrap" id="dictationWrap">
      <div class="dictation-header">
        <label class="dictation-label" for="${id}">${escapeHtml(label)}</label>
        <span class="dictation-pill">Voice dictation ready · or type</span>
      </div>
      <textarea
        id="${id}"
        class="story-textarea"
        placeholder="${escapeHtml(placeholder)}"
      >${escapeHtml(value)}</textarea>
      <div class="dictation-help-row">
        <span>Tip: Tap the box and speak with your voice-to-text tool, or type.</span>
        <div style="display:flex; gap:12px; align-items:center;">
          ${
            state.mode === 'demo' && exampleText
              ? `<button type="button" class="text-link-btn" id="insertDemoExampleBtn" data-example="${escapeHtml(exampleText)}">Use fixed example</button>`
              : ''
          }
          <button type="button" class="text-link-btn" id="toggleNoiseTipBtn">Trouble dictating?</button>
        </div>
      </div>
    </div>
    ${
      state.showNoiseTip
        ? `<div class="alert-box alert-info" role="note">
            If words came out wrong, moving to a quieter place, speaking in shorter sentences, or editing the text directly can help.
          </div>`
        : ''
    }
  `;
}

function renderAlerts() {
  let html = '';
  if (state.unclearMessage) {
    html += `<div class="alert-box alert-warn" role="alert">${escapeHtml(state.unclearMessage)}</div>`;
  }
  if (state.errorMessage) {
    html += `
      <div class="alert-box alert-error" role="alert">
        <div>${escapeHtml(state.errorMessage)}</div>
        ${
          state.canRetry
            ? `<div style="margin-top:10px;">
                <button id="retryActionBtn" class="btn btn-secondary btn-sm" type="button">Try again</button>
              </div>`
            : ''
        }
      </div>
    `;
  }
  if (state.saveMessage) {
    html += `<div class="alert-box alert-success" role="status">${escapeHtml(state.saveMessage)}</div>`;
  }
  return html;
}

function getDemoExampleForStep(slot) {
  if (!state.demoExamples) return '';
  const pack = state.demoExamples[state.replyLanguage] || state.demoExamples.english;
  return pack?.[slot] || '';
}

function renderStage() {
  const saved = loadSavedStory();

  if (state.isLoading) {
    stageContent.innerHTML = `
      <span class="step-pill">Kathaa is listening</span>
      <h1 class="kathaa-prompt">Thinking gently about your words…</h1>
      <p class="kathaa-subtext">Your confirmed Story Memory is safe.</p>
    `;
    return;
  }

  if (state.screen === 'welcome') {
    const welcomeText = 'Your story begins with your voice. Choose your reply language to begin.';
    stageContent.innerHTML = `
      <span class="step-pill">Welcome</span>
      <h1 class="kathaa-prompt">Tell your story, one quiet question at a time.</h1>
      <p class="kathaa-subtext">
        Speak into our focused text box using your voice-to-text tool, or type. You confirm every sentence before it joins your Story Memory.
      </p>
      ${renderSpeakRow(welcomeText)}

      ${
        !state.aiConnected
          ? `<div class="alert-box alert-warn" style="margin-bottom:18px;">
              <strong>Live AI is not connected.</strong> You can try the <strong>Scripted demo</strong> with a fixed example story. It is clearly marked and is not live AI.
            </div>`
          : `<div class="alert-box alert-info" style="margin-bottom:18px;">
              <strong>Live AI ready.</strong> Your story text is sent to the AI service only to ask questions and shape your draft.
            </div>`
      }

      <fieldset style="border:none; padding:0; margin:0;">
        <legend class="dictation-label" style="margin-bottom:8px;">Choose Kathaa’s reply language</legend>
        <div class="lang-grid">
          <label class="lang-option">
            <input type="radio" name="replyLanguage" value="english" ${state.replyLanguage === 'english' ? 'checked' : ''} />
            <span class="lang-card">
              <span class="lang-title">English</span>
              <span class="lang-desc">Replies in English</span>
            </span>
          </label>
          <label class="lang-option">
            <input type="radio" name="replyLanguage" value="hindi" ${state.replyLanguage === 'hindi' ? 'checked' : ''} />
            <span class="lang-card">
              <span class="lang-title">हिन्दी (Hindi)</span>
              <span class="lang-desc">हिन्दी में जवाब</span>
            </span>
          </label>
          <label class="lang-option">
            <input type="radio" name="replyLanguage" value="mixed" ${state.replyLanguage === 'mixed' ? 'checked' : ''} />
            <span class="lang-card">
              <span class="lang-title">Hindi-English</span>
              <span class="lang-desc">Mixed Hinglish</span>
            </span>
          </label>
        </div>
      </fieldset>

      <div class="action-stack">
        <button id="startStoryBtn" class="btn btn-primary" type="button">
          Start my story
        </button>

        <button
          id="continueSavedBtn"
          class="btn btn-secondary"
          type="button"
          ${saved ? '' : 'disabled'}
        >
          Continue saved story
        </button>

        ${
          saved
            ? `<div class="secondary-links">
                ${
                  state.confirmDeleteSaved
                    ? `<button id="confirmDeleteSavedBtn" class="btn btn-danger btn-sm" type="button">Yes, delete saved story</button>
                       <button id="cancelDeleteSavedBtn" class="btn btn-outline btn-sm" type="button">Cancel</button>`
                    : `<button id="deleteSavedBtn" class="text-link-btn" type="button">Delete saved story</button>`
                }
              </div>`
            : `<p class="memory-empty" style="text-align:center;">No saved story found in this browser yet.</p>`
        }
      </div>

      ${renderAlerts()}
    `;
    return;
  }

  if (state.screen === 'idea') {
    const promptText = 'Tell me a story idea. It can be just one moment.';
    stageContent.innerHTML = `
      <span class="step-pill">Step 1 · Beginning</span>
      <h1 class="kathaa-prompt">${escapeHtml(promptText)}</h1>
      <p class="kathaa-subtext">English, हिन्दी, or mixed Hinglish are all welcome. Your own words will be kept.</p>
      ${renderSpeakRow(promptText)}

      ${renderDictationBox({
        id: 'storyInputBox',
        label: 'Speak or type your story idea',
        placeholder: 'For example: My grandmother found an old locked brass trunk under her bed...',
        value: state.pendingInput,
        exampleText: getDemoExampleForStep('idea')
      })}

      ${renderAlerts()}

      <div class="action-stack">
        <button id="submitIdeaBtn" class="btn btn-primary" type="button">Review my words</button>
      </div>
    `;
    return;
  }

  if (state.screen === 'confirm') {
    const promptText = 'Is this what you meant?';
    stageContent.innerHTML = `
      <span class="step-pill">Confirm your words</span>
      <h1 class="kathaa-prompt">${promptText}</h1>
      <p class="kathaa-subtext">Nothing is saved to Story Memory until you choose <strong>Use this</strong>. You can edit any word below.</p>
      ${renderSpeakRow(promptText)}

      <div class="dictation-box-wrap">
        <div class="dictation-header">
          <label class="dictation-label" for="confirmEditableBox">Editable text</label>
          <span class="dictation-pill">${state.confirmEditMode ? 'Editing' : 'Ready to confirm'}</span>
        </div>
        <textarea id="confirmEditableBox" class="story-textarea">${escapeHtml(state.pendingInput)}</textarea>
      </div>

      ${renderAlerts()}

      <div class="action-row">
        <button id="useThisBtn" class="btn btn-primary" type="button" style="flex:1;">Use this</button>
        <button id="correctItBtn" class="btn btn-secondary" type="button" style="flex:1;">Correct it</button>
      </div>
    `;
    return;
  }

  if (state.screen === 'uncertain_names') {
    const promptText = 'Please check the spelling of these names before saving.';
    stageContent.innerHTML = `
      <span class="step-pill">Confirm Name Spelling</span>
      <h1 class="kathaa-prompt">${promptText}</h1>
      <p class="kathaa-subtext">Speech-to-text can sometimes misspell names. Edit if needed, then confirm.</p>
      ${renderSpeakRow(promptText)}

      ${state.pendingNames
        .map(
          (item, idx) => `
          <div class="name-confirm-item">
            <label class="dictation-label" for="nameCheck_${idx}">Detected name: ${escapeHtml(item.original)}</label>
            <input
              id="nameCheck_${idx}"
              class="input-inline"
              type="text"
              data-name-index="${idx}"
              value="${escapeHtml(item.corrected)}"
            />
            <span class="memory-subtitle">${escapeHtml(item.reason)}</span>
          </div>
        `
        )
        .join('')}

      <div class="action-stack">
        <button id="confirmNamesBtn" class="btn btn-primary" type="button">Confirm spelling</button>
      </div>
    `;
    return;
  }

  if (state.screen === 'conflict') {
    const conflict = state.pendingConflicts[0];
    const promptText = 'This detail differs from Story Memory. Which should we keep?';
    stageContent.innerHTML = `
      <span class="step-pill">Resolve Conflicting Facts</span>
      <h1 class="kathaa-prompt">${promptText}</h1>
      <p class="kathaa-subtext">${escapeHtml(conflict?.summary || 'Two details do not match.')}</p>
      ${renderSpeakRow(promptText)}

      <div class="conflict-grid">
        <div class="conflict-card">
          <div class="conflict-label">Already in Story Memory</div>
          <div>${escapeHtml(conflict?.existingFact || '')}</div>
        </div>
        <div class="conflict-card conflict-card--new">
          <div class="conflict-label">Your new answer</div>
          <div>${escapeHtml(conflict?.newFact || '')}</div>
        </div>
      </div>

      <div class="action-stack">
        <button id="conflictUseNewBtn" class="btn btn-primary" type="button">Use new answer</button>
        <div class="action-row" style="margin-top:0;">
          <button id="conflictKeepSavedBtn" class="btn btn-secondary" type="button" style="flex:1;">Keep saved fact</button>
          <button id="conflictKeepBothBtn" class="btn btn-outline" type="button" style="flex:1;">Keep both</button>
        </div>
      </div>
    `;
    return;
  }

  if (state.screen === 'question') {
    const slot = getSlotByIndex(state.questionIndex) || 'character';
    stageContent.innerHTML = `
      ${
        state.welcomeBackBanner
          ? `<div class="alert-box alert-success" style="margin:0 0 16px;" role="status">
              <strong>Welcome back. Let's continue your story.</strong>
            </div>`
          : ''
      }
      <span class="step-pill">${getSlotTitle(slot)}</span>
      <h1 class="kathaa-prompt">${escapeHtml(state.currentQuestion)}</h1>
      ${renderSpeakRow(state.currentQuestion)}

      ${renderDictationBox({
        id: 'storyInputBox',
        label: 'Speak or type your answer',
        placeholder: 'Share as much or as little as you know...',
        value: state.pendingInput,
        exampleText: getDemoExampleForStep(slot)
      })}

      ${renderAlerts()}

      <div class="action-stack">
        <button id="submitQuestionBtn" class="btn btn-primary" type="button">Review my answer</button>
        <div class="action-row" style="margin-top:0;">
          <button id="skipQuestionBtn" class="btn btn-secondary" type="button" style="flex:1;">Skip</button>
          <button id="unknownQuestionBtn" class="btn btn-outline" type="button" style="flex:1;">I don't know</button>
        </div>
        <div class="secondary-links">
          <button id="saveProgressBtn" class="text-link-btn" type="button">Save story</button>
        </div>
      </div>
    `;
    return;
  }

  if (state.screen === 'ready_draft') {
    const promptText = 'We have your confirmed story notes. Ready to create your draft?';
    stageContent.innerHTML = `
      ${
        state.welcomeBackBanner
          ? `<div class="alert-box alert-success" style="margin:0 0 16px;" role="status">
              <strong>Welcome back. Let's continue your story.</strong>
            </div>`
          : ''
      }
      <span class="step-pill">Ready for your draft</span>
      <h1 class="kathaa-prompt">${promptText}</h1>
      <p class="kathaa-subtext">
        Kathaa will write a 150–250 word draft (or shorter if details are brief) using only your confirmed Story Memory and leaving open questions untouched.
      </p>
      ${renderSpeakRow(promptText)}

      ${renderAlerts()}

      <div class="action-stack">
        <button id="createDraftBtn" class="btn btn-primary" type="button">Create draft</button>
        <button id="saveBeforeDraftBtn" class="btn btn-secondary" type="button">Save story</button>
      </div>
    `;
    return;
  }

  if (state.screen === 'draft') {
    stageContent.innerHTML = `
      ${
        state.welcomeBackBanner
          ? `<div class="alert-box alert-success" style="margin:0 0 16px;" role="status">
              <strong>Welcome back. Let's continue your story.</strong>
            </div>`
          : ''
      }
      <span class="step-pill">Your Story Draft</span>
      <div class="draft-meta">
        <span><strong>${state.draftWordCount} words</strong></span>
        <span>${escapeHtml(state.draftNote || 'Built from your confirmed Story Memory')}</span>
      </div>

      ${
        state.draftNeedsReview
          ? `<div class="alert-box alert-warn" role="status">
              <strong>Story Memory was updated.</strong> Your draft is flagged for review.
              <div style="margin-top:10px;">
                <button id="updateFromMemoryBtn" class="btn btn-secondary btn-sm" type="button">Propose updated draft</button>
              </div>
            </div>`
          : ''
      }

      <div class="draft-paper">${escapeHtml(state.draft)}</div>

      ${renderSpeakRow(state.draft)}

      <p class="kathaa-subtext" style="font-size:0.9rem;">
        Please review your draft for any misheard words or details that do not feel like yours.
      </p>

      ${renderAlerts()}

      <div class="action-stack">
        <button id="suggestChangeBtn" class="btn btn-primary" type="button">Suggest a change</button>
        <div class="action-row" style="margin-top:0;">
          <button id="saveStoryBtn" class="btn btn-secondary" type="button" style="flex:1;">Save story</button>
          <button id="startNewBtn" class="btn btn-outline" type="button" style="flex:1;">Start another</button>
        </div>
        ${
          loadSavedStory()
            ? `<div class="secondary-links">
                ${
                  state.confirmDeleteSaved
                    ? `<button id="confirmDeleteSavedBtn" class="btn btn-danger btn-sm" type="button">Yes, delete saved story</button>
                       <button id="cancelDeleteSavedBtn" class="btn btn-outline btn-sm" type="button">Cancel</button>`
                    : `<button id="deleteSavedBtn" class="text-link-btn" type="button">Delete saved story</button>`
                }
              </div>`
            : ''
        }
      </div>
    `;
    return;
  }

  if (state.screen === 'suggest_change') {
    const promptText = 'What would you like to change in your draft?';
    stageContent.innerHTML = `
      <span class="step-pill">Correct or Refine Draft</span>
      <h1 class="kathaa-prompt">${promptText}</h1>
      <p class="kathaa-subtext">Tell Kathaa which name, detail, or wording to change. You will review the proposed draft with Accept or Reject.</p>
      ${renderSpeakRow(promptText)}

      ${renderDictationBox({
        id: 'storyInputBox',
        label: 'Speak or type your correction',
        placeholder: 'For example: Change Aarav to Kabir...',
        value: state.pendingInput,
        exampleText: getDemoExampleForStep('correction')
      })}

      ${renderAlerts()}

      <div class="action-stack">
        <button id="submitChangeBtn" class="btn btn-primary" type="button">Review correction</button>
        <button id="cancelChangeBtn" class="btn btn-secondary" type="button">Back to draft</button>
      </div>
    `;
    return;
  }

  if (state.screen === 'review_change') {
    const p = state.proposedChange;
    const promptText = 'Please review this proposed change.';
    stageContent.innerHTML = `
      <span class="step-pill">Review Proposed Change</span>
      <h1 class="kathaa-prompt">${promptText}</h1>
      <p class="kathaa-subtext">${escapeHtml(p?.changeSummary || '')}</p>
      ${renderSpeakRow(p?.proposedDraft || '')}

      <div class="diff-grid">
        <div class="diff-box">
          <div class="conflict-label">Current draft</div>
          <div>${escapeHtml(state.draft)}</div>
        </div>
        <div class="diff-box diff-box--proposed">
          <div class="conflict-label">Proposed draft (${p?.wordCount || 0} words)</div>
          <div>${escapeHtml(p?.proposedDraft || '')}</div>
        </div>
      </div>

      <div class="action-row">
        <button id="acceptChangeBtn" class="btn btn-primary" type="button" style="flex:1;">Accept</button>
        <button id="rejectChangeBtn" class="btn btn-secondary" type="button" style="flex:1;">Reject</button>
      </div>
    `;
  }
}

function renderMemoryPanel() {
  const total = countMemoryItems();
  memoryCountBadge.textContent = String(total);

  if (state.draft && state.draftNeedsReview) {
    memoryDraftFlag.classList.remove('hidden');
  } else {
    memoryDraftFlag.classList.add('hidden');
  }

  const sections = [
    { key: 'characters', title: 'Characters' },
    { key: 'relationships', title: 'Relationships' },
    { key: 'places', title: 'Places' },
    { key: 'events', title: 'Events' },
    { key: 'unansweredQuestions', title: 'Unanswered questions' }
  ];

  memoryListContainer.innerHTML = sections
    .map(({ key, title }) => {
      const items = state.memory[key] || [];
      if (items.length === 0) {
        return `
          <div>
            <h3 class="memory-group-title">${title}</h3>
            <p class="memory-empty">None confirmed yet</p>
          </div>
        `;
      }

      return `
        <div>
          <h3 class="memory-group-title">${title}</h3>
          ${items
            .map((item, idx) => {
              const itemKey = `${key}:${idx}`;
              const isEditing = state.editingMemoryKey === itemKey;
              if (isEditing) {
                return `
                  <div class="memory-item">
                    <input
                      class="input-inline"
                      id="memoryEditInput"
                      type="text"
                      value="${escapeHtml(state.editingMemoryValue)}"
                    />
                    <div class="memory-item-actions">
                      <button class="btn btn-primary btn-sm" type="button" data-save-mem="${itemKey}">Save</button>
                      <button class="btn btn-secondary btn-sm" type="button" data-cancel-mem="1">Cancel</button>
                    </div>
                  </div>
                `;
              }
              return `
                <div class="memory-item">
                  <div>${escapeHtml(item)}</div>
                  <div class="memory-item-actions">
                    <button class="text-link-btn" type="button" data-edit-mem="${itemKey}">Edit</button>
                    <button class="text-link-btn" type="button" data-del-mem="${itemKey}">Remove</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    })
    .join('');
}

function focusInputBox() {
  requestAnimationFrame(() => {
    const box = document.getElementById('storyInputBox') || document.getElementById('confirmEditableBox');
    if (box) {
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    }
  });
}

function render() {
  renderHeaderStatus();
  renderStage();
  renderMemoryPanel();
}

/* ---------------- Event Listeners ---------------- */
stageContent.addEventListener('click', (e) => {
  const target = e.target.closest('button');
  if (!target) return;

  const id = target.id;
  if (id === 'readAloudBtn') {
    speakText(target.getAttribute('data-speak-text') || '');
    return;
  }
  if (id === 'insertDemoExampleBtn') {
    const box = document.getElementById('storyInputBox');
    if (box) {
      box.value = target.getAttribute('data-example') || '';
      state.pendingInput = box.value;
      state.errorMessage = '';
      box.focus();
    }
    return;
  }
  if (id === 'toggleNoiseTipBtn') {
    state.showNoiseTip = !state.showNoiseTip;
    render();
    return;
  }
  if (id === 'retryActionBtn' && typeof state.retryFn === 'function') {
    state.retryFn();
    return;
  }

  if (id === 'startStoryBtn') {
    const checked = document.querySelector('input[name="replyLanguage"]:checked');
    if (checked) state.replyLanguage = checked.value;
    state.memory = EMPTY_MEMORY();
    state.questionIndex = 0;
    state.draft = '';
    state.draftNeedsReview = false;
    state.welcomeBackBanner = false;
    state.pendingInput = '';
    state.errorMessage = '';
    state.saveMessage = '';
    state.screen = 'idea';
    render();
    focusInputBox();
    return;
  }

  if (id === 'continueSavedBtn') {
    continueSavedStory();
    return;
  }

  if (id === 'deleteSavedBtn') {
    state.confirmDeleteSaved = true;
    render();
    return;
  }
  if (id === 'cancelDeleteSavedBtn') {
    state.confirmDeleteSaved = false;
    render();
    return;
  }
  if (id === 'confirmDeleteSavedBtn') {
    deleteSavedStory();
    return;
  }

  if (id === 'submitIdeaBtn') return handleInputSubmit('idea');
  if (id === 'submitQuestionBtn') return handleInputSubmit('question');
  if (id === 'submitChangeBtn') return handleInputSubmit('suggest_change');

  if (id === 'useThisBtn') return confirmUseInput();
  if (id === 'correctItBtn') {
    state.confirmEditMode = true;
    const box = document.getElementById('confirmEditableBox');
    if (box) state.pendingInput = box.value;
    render();
    focusInputBox();
    return;
  }

  if (id === 'confirmNamesBtn') return finalizeNameConfirmation();
  if (id === 'conflictUseNewBtn') return resolveConflict('use_new');
  if (id === 'conflictKeepSavedBtn') return resolveConflict('keep_saved');
  if (id === 'conflictKeepBothBtn') return resolveConflict('keep_both');

  if (id === 'skipQuestionBtn') return handleSkipOrUnknown(false);
  if (id === 'unknownQuestionBtn') return handleSkipOrUnknown(true);

  if (id === 'createDraftBtn') return runGenerateDraft();
  if (id === 'saveProgressBtn' || id === 'saveBeforeDraftBtn' || id === 'saveStoryBtn') {
    persistStory();
    return;
  }

  if (id === 'suggestChangeBtn') {
    state.pendingInput = '';
    state.errorMessage = '';
    state.screen = 'suggest_change';
    render();
    focusInputBox();
    return;
  }
  if (id === 'cancelChangeBtn') {
    state.screen = 'draft';
    render();
    return;
  }
  if (id === 'updateFromMemoryBtn') {
    runProposeCorrection('');
    return;
  }
  if (id === 'acceptChangeBtn') {
    if (state.proposedChange) {
      state.draft = state.proposedChange.proposedDraft;
      state.draftWordCount = state.proposedChange.wordCount;
      state.draftNeedsReview = false;
      state.proposedChange = null;
    }
    state.screen = 'draft';
    render();
    return;
  }
  if (id === 'rejectChangeBtn') {
    state.proposedChange = null;
    state.screen = 'draft';
    render();
    return;
  }
  if (id === 'startNewBtn') {
    resetToWelcome();
  }
});

stageContent.addEventListener('change', (e) => {
  if (e.target.name === 'replyLanguage') {
    state.replyLanguage = e.target.value;
    state.voiceNotice = '';
  }
});

// Story Memory interactions
memoryListContainer.addEventListener('click', (e) => {
  const editAttr = e.target.getAttribute('data-edit-mem');
  if (editAttr) {
    const [cat, idxStr] = editAttr.split(':');
    state.editingMemoryKey = editAttr;
    state.editingMemoryValue = state.memory[cat][Number(idxStr)] || '';
    renderMemoryPanel();
    const input = document.getElementById('memoryEditInput');
    if (input) input.focus();
    return;
  }

  const saveAttr = e.target.getAttribute('data-save-mem');
  if (saveAttr) {
    const [cat, idxStr] = saveAttr.split(':');
    const input = document.getElementById('memoryEditInput');
    const nextVal = input ? input.value.trim() : '';
    if (nextVal) {
      state.memory[cat][Number(idxStr)] = nextVal;
      if (state.draft) {
        state.draftNeedsReview = true;
      }
    }
    state.editingMemoryKey = null;
    state.editingMemoryValue = '';
    render();
    return;
  }

  if (e.target.getAttribute('data-cancel-mem')) {
    state.editingMemoryKey = null;
    state.editingMemoryValue = '';
    renderMemoryPanel();
    return;
  }

  const delAttr = e.target.getAttribute('data-del-mem');
  if (delAttr) {
    const [cat, idxStr] = delAttr.split(':');
    state.memory[cat].splice(Number(idxStr), 1);
    if (state.draft) {
      state.draftNeedsReview = true;
    }
    render();
  }
});

flagRefreshDraftBtn.addEventListener('click', () => {
  closeDrawer();
  runProposeCorrection('');
});

function openDrawer() {
  memoryPanel.classList.add('open');
  drawerBackdrop.classList.remove('hidden');
  memoryDrawerToggle.setAttribute('aria-expanded', 'true');
}

function closeDrawer() {
  memoryPanel.classList.remove('open');
  drawerBackdrop.classList.add('hidden');
  memoryDrawerToggle.setAttribute('aria-expanded', 'false');
}

memoryDrawerToggle.addEventListener('click', openDrawer);
closeMemoryBtn.addEventListener('click', closeDrawer);
drawerBackdrop.addEventListener('click', closeDrawer);
homeLogoBtn.addEventListener('click', resetToWelcome);

if ('speechSynthesis' in window) {
  window.speechSynthesis.addEventListener?.('voiceschanged', () => {
    // Voices populated asynchronously in some browsers
  });
}

checkHealth();
