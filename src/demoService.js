/**
 * Fixed-example Scripted Demo service used ONLY when live AI is not connected.
 * Deterministic and clearly separated from live AI so it is never presented as live AI.
 */

export const FIXED_DEMO_EXAMPLES = {
  english: {
    label: 'English example: Grandmother’s brass trunk',
    idea: 'My Dadi Meera found an old locked brass trunk under her heavy wooden bed after forty quiet years, with a faded red cotton ribbon tied twice around its rusted handle.',
    character: 'Dadi Meera is 72 years old, soft-spoken yet quietly stubborn when her mind is made up. Before her eyesight weakened, she used to write long letters in a small blue cloth-bound notebook every night and lock them safely away.',
    setting: 'The moment happens in her sunlit courtyard house in Lucknow during a cool October evening when warm rain taps gently against the old neem tree outside the stone verandah.',
    conflict: 'Her grandson Aarav wants to break the rusted lock open right away to read every page inside, while Dadi Meera fears the old words might reopen a painful family silence.',
    correction: 'Change Aarav to Kabir'
  },
  hindi: {
    label: 'हिन्दी उदाहरण: दादी का पीतल का संदूक',
    idea: 'मेरी दादी मीरा को चालीस साल बाद अपने लकड़ी के पलंग के नीचे एक पुराना बंद पीतल का संदूक मिला, जिसके हैंडल पर एक पुराना लाल सूती धागा दो बार बँधा हुआ था।',
    character: 'दादी मीरा 72 साल की हैं, बहुत शांत स्वभाव की हैं लेकिन अपने फैसलों पर अटल रहती हैं। पहले वे हर रात चुपचाप एक नीली कॉपी में लंबी चिट्ठियाँ लिखा करती थीं।',
    setting: 'यह घटना अक्टूबर की एक शांत शाम लखनऊ के उनके पुराने आँगन वाले घर में होती है, जब बाहर बरामदे के पास नीम के पेड़ पर हल्की बारिश की बूँदें गिर रही थीं।',
    conflict: 'उनका पोता आरव अभी जंग लगा ताला तोड़कर संदूक खोलना चाहता है, लेकिन दादी डरती हैं कि अंदर रखी पुरानी यादें परिवार में दबी हुई चुप्पी को फिर से जगा देंगी।',
    correction: 'आरव को कबीर कर दें'
  },
  mixed: {
    label: 'Hindi-English mixed example: Dadi’s old trunk',
    idea: 'Meri Dadi Meera ko 40 years baad apne heavy wooden bed ke neeche ek purana locked brass trunk mila, jiske handle par ek faded red ribbon do baar bandha hua tha.',
    character: 'Dadi Meera 72 saal ki hain, bahut gentle par stubborn hain. Pehle woh har raat ek small blue notebook mein secret letters likhti thin aur unhe lock karke rakhti thin.',
    setting: 'Yeh moment Lucknow ke unke purane courtyard house mein hota hai, ek cool October evening jab verandah ke bahar neem tree par halki barish ho rahi thi.',
    conflict: 'Unka grandson Aarav abhi rusted lock todna chahta hai taaki andar ke pages padh sake, par Dadi Meera ko dar hai ki purane letters family ke purane dard ko wapas le aayenge.',
    correction: 'Change Aarav to Kabir'
  }
};

function countWords(text) {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

const STOP_NAMES = new Set([
  'I', 'My', 'The', 'A', 'An', 'In', 'On', 'At', 'After', 'During', 'Her', 'His',
  'Their', 'She', 'He', 'They', 'We', 'It', 'October', 'November', 'December',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
  'Sunday', 'Dadi', 'Nani', 'Baba', 'Papa', 'Mamma', 'Meri', 'Unka', 'Story',
  'Yes', 'No', 'Change', 'Keep', 'Lucknow', 'Delhi', 'Mumbai', 'Bihar', 'Jaipur',
  'India', 'Hindi', 'English'
]);

/**
 * Extracts likely personal names whose spelling a dictation user may want to verify.
 */
export function detectUncertainNames(text) {
  const names = new Set();
  const latinMatches = text.match(/\b[A-Z][a-z]{2,}\b/g) || [];
  for (const token of latinMatches) {
    if (!STOP_NAMES.has(token)) {
      names.add(token);
    }
  }

  // Also check common Hindi honorific + name patterns in Devanagari
  const devanagariPattern = /(?:दादी|नानी|चाचा|मामा|भाई|दोस्त|पोता|पोती|बेटा|बेटी)\s+([\u0900-\u097F]{2,})/g;
  let match;
  while ((match = devanagariPattern.exec(text)) !== null) {
    if (match[1]) names.add(match[1]);
  }

  return Array.from(names).slice(0, 3).map((name) => ({
    name,
    reason: 'Spoken names can be misspelled by speech-to-text.'
  }));
}

/**
 * Checks for common garbled / unclear fragments without flagging valid mixed Hindi-English.
 */
export function isTextUnclear(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return false;
  if (trimmed.length < 4) return true;
  if (/^[^\p{L}\p{N}]+$/u.test(trimmed)) return true;
  if (/(\?\?\?|\[unclear\]|\[inaudible\]|asdf|blah blah)/i.test(trimmed)) return true;
  return false;
}

/**
 * Detects simple, concrete factual conflicts between a new confirmed sentence and saved Story Memory.
 */
export function detectConflicts(text, memory) {
  const conflicts = [];
  const existingFacts = [
    ...(memory?.characters || []),
    ...(memory?.relationships || []),
    ...(memory?.places || []),
    ...(memory?.events || [])
  ];

  // Check age conflicts (e.g., "72 years old" vs "25 years old")
  const newAgeMatch = text.match(/\b(\d{1,3})\s*(?:years?\s*old|साल|saal(?:\s*ki|\s*ka)?|ki hain|ka hai|yr|yrs)\b/i);
  if (newAgeMatch) {
    const newAge = newAgeMatch[1];
    for (const fact of existingFacts) {
      const oldAgeMatch = fact.match(/\b(\d{1,3})\s*(?:years?\s*old|साल|saal(?:\s*ki|\s*ka)?|ki hain|ka hai|yr|yrs)\b/i);
      if (oldAgeMatch && oldAgeMatch[1] !== newAge) {
        conflicts.push({
          category: 'characters',
          existingFact: fact,
          newFact: text.trim(),
          summary: `Age changed from ${oldAgeMatch[1]} to ${newAge}.`
        });
        break;
      }
    }
  }

  // Check place conflicts (e.g., "in Lucknow" vs "in Jaipur")
  const placeRegex = /\b(?:in|at|from)\s+([A-Z][a-z]{2,})\b/g;
  const newPlaces = [];
  let m;
  while ((m = placeRegex.exec(text)) !== null) {
    if (!STOP_NAMES.has(m[1]) || ['Lucknow', 'Delhi', 'Mumbai', 'Bihar', 'Jaipur'].includes(m[1])) {
      newPlaces.push(m[1]);
    }
  }
  if (newPlaces.length > 0 && (memory?.places || []).length > 0) {
    for (const savedPlace of memory.places) {
      for (const np of newPlaces) {
        const savedCityMatch = savedPlace.match(/\b(?:in|at|from)\s+([A-Z][a-z]{2,})\b/);
        if (savedCityMatch && savedCityMatch[1] !== np) {
          conflicts.push({
            category: 'places',
            existingFact: savedPlace,
            newFact: text.trim(),
            summary: `Place mentions ${np}, while Story Memory has ${savedCityMatch[1]}.`
          });
          break;
        }
      }
    }
  }

  // Check relationship / name replacement conflict if someone says "brother" vs "grandson" or "not X"
  const relationPairs = [
    ['grandson', 'brother'],
    ['granddaughter', 'sister'],
    ['mother', 'sister'],
    ['father', 'uncle'],
    ['पोता', 'भाई']
  ];
  const lower = text.toLowerCase();
  for (const [a, b] of relationPairs) {
    const hasA = lower.includes(a);
    const hasB = lower.includes(b);
    if (hasA || hasB) {
      const target = hasA ? b : a;
      for (const fact of memory?.relationships || []) {
        if (fact.toLowerCase().includes(target)) {
          conflicts.push({
            category: 'relationships',
            existingFact: fact,
            newFact: text.trim(),
            summary: `Relationship differs from "${fact}".`
          });
          break;
        }
      }
    }
  }

  return conflicts;
}

/**
 * Rule-based extraction of confirmed facts into Story Memory categories.
 */
export function extractFactsRuleBased(text, stepKind, questionSlot) {
  const trimmed = text.trim();
  const facts = {
    characters: [],
    relationships: [],
    places: [],
    events: [],
    unansweredQuestions: []
  };

  if (!trimmed) return facts;

  if (stepKind === 'idea') {
    facts.events.push(trimmed);
    const names = detectUncertainNames(trimmed).map((n) => n.name);
    if (names.length > 0) {
      facts.characters.push(`Mentioned in idea: ${names.join(', ')}`);
    }
    return facts;
  }

  if (questionSlot === 'character') {
    facts.characters.push(trimmed);
    if (/(grandson|granddaughter|sister|brother|mother|father|dadi|nani|friend|पोता|पोती|दादी|नानी)/i.test(trimmed)) {
      facts.relationships.push(trimmed);
    }
  } else if (questionSlot === 'setting') {
    facts.places.push(trimmed);
  } else if (questionSlot === 'conflict') {
    facts.events.push(trimmed);
    if (/(grandson|granddaughter|sister|brother|mother|father|dadi|nani|family|पोता|परिवार)/i.test(trimmed)) {
      facts.relationships.push(trimmed);
    }
  }

  return facts;
}

function localizedQuestion(slot, replyLanguage, memory) {
  const firstEvent = memory?.events?.[0] || '';
  const firstChar = memory?.characters?.[0] || '';
  const firstPlace = memory?.places?.[0] || '';

  const snippet = (str) => (str.length > 70 ? `${str.slice(0, 67)}...` : str);

  if (replyLanguage === 'hindi') {
    if (slot === 'character') {
      return firstEvent
        ? `आपने बताया: "${snippet(firstEvent)}"। इस कहानी का मुख्य किरदार कौन है, और उनकी खास बात क्या है?`
        : 'इस कहानी का मुख्य किरदार कौन है, और उनकी खास बात क्या है?';
    }
    if (slot === 'setting') {
      return firstChar
        ? `${snippet(firstChar)} को ध्यान में रखते हुए, यह कहानी किस जगह और किस समय पर घटती है?`
        : 'यह कहानी किस जगह और किस समय पर घटती है?';
    }
    if (slot === 'conflict') {
      const anchor = firstPlace || firstChar || firstEvent;
      return anchor
        ? `"${snippet(anchor)}" के बीच, कहानी की मुख्य उलझन या टकराव क्या है?`
        : 'इस कहानी में मुख्य उलझन, डर या टकराव क्या है?';
    }
  }

  if (replyLanguage === 'mixed') {
    if (slot === 'character') {
      return firstEvent
        ? `Aapne share kiya: "${snippet(firstEvent)}". Is story ka main character kaun hai, aur unki khaas baat kya hai?`
        : 'Is story ka main character kaun hai, aur unki khaas baat kya hai?';
    }
    if (slot === 'setting') {
      return firstChar
        ? `${snippet(firstChar)} ke saath, yeh moment kis jagah aur kis waqt par hota hai?`
        : 'Yeh story kis jagah aur kis waqt par set hai?';
    }
    if (slot === 'conflict') {
      const anchor = firstPlace || firstChar || firstEvent;
      return anchor
        ? `"${snippet(anchor)}" mein sabse badi tension ya mushkil kya hai?`
        : 'Is story mein main conflict ya mushkil kya hai?';
    }
  }

  // English default
  if (slot === 'character') {
    return firstEvent
      ? `You shared: "${snippet(firstEvent)}". Who is the main person in this moment, and what should we know about them?`
      : 'Who is the main person in this story, and what should we know about them?';
  }
  if (slot === 'setting') {
    return firstChar
      ? `Thinking of ${snippet(firstChar)}, where and when does this moment take place?`
      : 'Where and when does this story take place?';
  }
  if (slot === 'conflict') {
    const anchor = firstPlace || firstChar || firstEvent;
    return anchor
      ? `In this setting (${snippet(anchor)}), what tension, worry, or choice is standing in the way?`
      : 'What tension, worry, or choice is standing in the way?';
  }
  return null;
}

export function demoAnalyzeInput({ text, stepKind, questionSlot, replyLanguage, memory }) {
  if (isTextUnclear(text)) {
    return {
      mode: 'demo',
      isUnclear: true,
      unclearPrompt: "I'm not sure about this part. What did you mean?",
      uncertainNames: [],
      conflicts: [],
      extractedFacts: null,
      nextQuestion: null
    };
  }

  const uncertainNames = detectUncertainNames(text);
  const conflicts = detectConflicts(text, memory);
  const extractedFacts = extractFactsRuleBased(text, stepKind, questionSlot);

  // Merge preview for generating the next grounded question
  const previewMemory = {
    characters: [...(memory?.characters || []), ...extractedFacts.characters],
    relationships: [...(memory?.relationships || []), ...extractedFacts.relationships],
    places: [...(memory?.places || []), ...extractedFacts.places],
    events: [...(memory?.events || []), ...extractedFacts.events],
    unansweredQuestions: [...(memory?.unansweredQuestions || [])]
  };

  let nextSlot = null;
  if (stepKind === 'idea') nextSlot = 'character';
  else if (questionSlot === 'character') nextSlot = 'setting';
  else if (questionSlot === 'setting') nextSlot = 'conflict';
  else nextSlot = null;

  const nextQuestion = nextSlot ? localizedQuestion(nextSlot, replyLanguage, previewMemory) : null;

  return {
    mode: 'demo',
    isUnclear: false,
    uncertainNames,
    conflicts,
    extractedFacts,
    nextSlot,
    nextQuestion
  };
}

export function demoNextQuestion({ slot, replyLanguage, memory }) {
  return {
    mode: 'demo',
    nextSlot: slot,
    nextQuestion: localizedQuestion(slot, replyLanguage, memory)
  };
}

/**
 * Generates a faithful draft strictly from confirmed Story Memory in Scripted Demo mode.
 * Never adds unprovided major characters, events, or a resolved ending.
 */
export function demoGenerateDraft({ replyLanguage, memory }) {
  const events = memory?.events || [];
  const characters = memory?.characters || [];
  const relationships = memory?.relationships || [];
  const places = memory?.places || [];
  const unknowns = memory?.unansweredQuestions || [];

  const totalFacts = events.length + characters.length + relationships.length + places.length;

  const lines = [];
  if (replyLanguage === 'hindi') {
    if (places.length) lines.push(`यह कहानी ${places.join(' और ')} से शुरू होती है।`);
    if (characters.length) lines.push(`कहानी के केंद्र में ये बातें हैं: ${characters.join('। ')}।`);
    if (relationships.length) lines.push(`उनके बीच का रिश्ता यह है: ${relationships.join('। ')}।`);
    if (events.length) lines.push(`${events.join('। ')}।`);
    if (unknowns.length) {
      lines.push(`अभी कुछ सवाल खुले हैं—जैसे: ${unknowns.join('; ')}। आगे क्या होगा, यह अभी तय नहीं है।`);
    } else if (totalFacts >= 3) {
      lines.push('इस पल में सब कुछ ठहरा हुआ लगता है, और आगे क्या रास्ता चुना जाएगा, यह अभी अनकहा ही रहता है।');
    }
  } else if (replyLanguage === 'mixed') {
    if (places.length) lines.push(`Yeh kahani ${places.join(' aur ')} mein set hai.`);
    if (characters.length) lines.push(`Yahan main baat character ke baare mein hai: ${characters.join(' ')}`);
    if (relationships.length) lines.push(`Rishton ki baat karein toh: ${relationships.join(' ')}`);
    if (events.length) lines.push(`${events.join(' ')}`);
    if (unknowns.length) {
      lines.push(`Abhi kuch sawaal open hain—jaise ${unknowns.join('; ')}. Aage kya hoga, yeh abhi khula chhoda gaya hai.`);
    } else if (totalFacts >= 3) {
      lines.push('Is waqt sab kuch ek mod par ruka hua hai, aur aage kya hoga yeh abhi open hai.');
    }
  } else {
    if (places.length) {
      lines.push(`The story takes place here: ${places.join(' ')}`);
    }
    if (characters.length) {
      lines.push(`At the heart of this moment: ${characters.join(' ')}`);
    }
    if (relationships.length) {
      lines.push(`Between them: ${relationships.join(' ')}`);
    }
    if (events.length) {
      lines.push(`${events.join(' ')}`);
    }
    if (unknowns.length) {
      lines.push(`Some questions remain open for now: ${unknowns.join('; ')}. Nothing beyond what was shared is decided yet.`);
    } else if (totalFacts >= 3) {
      lines.push('The moment rests right here, holding the tension without rushing toward an ending that has not been told.');
    }
  }

  let draft = lines.join('\n\n').trim();
  if (!draft) {
    draft =
      replyLanguage === 'hindi'
        ? 'अभी कहानी की पक्की जानकारी बहुत कम है। जो आपने बताया है, वही यहाँ रखा गया है।'
        : 'Only a few details have been confirmed so far, so this draft stays brief and leaves the rest open.';
  }

  return {
    mode: 'demo',
    draft,
    wordCount: countWords(draft),
    note: 'Scripted demo draft built strictly from your confirmed Story Memory.'
  };
}

export function demoProposeCorrection({ replyLanguage, currentDraft, memory, correctionRequest }) {
  let proposed = currentDraft || demoGenerateDraft({ replyLanguage, memory }).draft;
  let changeSummary = 'Updated the draft based on your confirmed Story Memory.';

  const req = String(correctionRequest || '').trim();
  if (req) {
    // Support simple "change X to Y" or "replace X with Y" in demo mode
    const changeMatch = req.match(/(?:change|replace|badal(?:kar)?)\s+["']?([^"']+?)["']?\s+(?:to|with|ko|kar)\s+["']?([^"'.]+)["']?/i);
    if (changeMatch) {
      const fromWord = changeMatch[1].trim();
      const toWord = changeMatch[2].trim();
      const escaped = fromWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
      if (regex.test(proposed)) {
        proposed = proposed.replace(regex, toWord);
        changeSummary = `Replaced "${fromWord}" with "${toWord}".`;
      } else {
        proposed = `${proposed}\n\n[Note to include: ${req}]`;
        changeSummary = `Added your requested note: "${req}".`;
      }
    } else {
      proposed = demoGenerateDraft({ replyLanguage, memory }).draft;
      if (!proposed.includes(req)) {
        proposed = `${proposed}\n\n${req}`;
      }
      changeSummary = `Applied your requested change: "${req}".`;
    }
  } else {
    proposed = demoGenerateDraft({ replyLanguage, memory }).draft;
    changeSummary = 'Refreshed the draft to match your updated Story Memory.';
  }

  return {
    mode: 'demo',
    proposedDraft: proposed.trim(),
    wordCount: countWords(proposed),
    changeSummary
  };
}
