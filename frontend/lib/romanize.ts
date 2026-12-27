const DEV_WORDS: Record<string, string> = {
  "इडली": "idli", "इडलि": "idli", "चाहिए": "chahiye", "हाँ": "haan", "हां": "haan",
  "नहीं": "nahi", "क्या": "kya", "है": "hai", "हैं": "hain", "करो": "karo",
  "कर": "kar", "दो": "do", "ठीक": "theek", "अच्छा": "achha", "बजट": "budget",
  "के": "ke", "अंदर": "andar", "में": "mein", "और": "aur", "एक": "ek",
  "दोस्त": "dost", "खाना": "khana", "ऑर्डर": "order", "आर्डर": "order",
  "कन्फर्म": "confirm", "प्लीज": "please", "मेरा": "mera", "मेरी": "meri",
  "आप": "aap", "आपके": "aapke", "तुम": "tum", "यह": "yeh", "वह": "woh", "से": "se",
  "को": "ko", "का": "ka", "की": "ki", "पर": "par", "लिए": "liye", "मैं": "main",
  "रहा": "raha", "रही": "rahi", "हूँ": "hoon", "हूं": "hoon", "ढूंढ": "dhoondh",
};

const TEL_WORDS: Record<string, string> = {
  "ఇడ్లీ": "idli", "కావాలి": "kavali", "లోపు": "lopu", "అవును": "avunu",
  "చెయ్యి": "cheyyi", "చేయి": "cheyyi", "బడ్జెట్": "budget", "ఆర్డర్": "order",
  "కన్ఫర్మ్": "confirm", "సరే": "sare", "బాగుంది": "bagundi", "నాకు": "naaku",
  "ఇంకొకటి": "inkokati", "రెండు": "rendu", "చెయ్యాలా": "cheyyala",
};

const DEV_VOWELS: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri",
  "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ऍ": "e",
};
const DEV_MATRA: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri",
  "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e",
};
const DEV_CONS: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n",
  "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
  "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
  "य": "y", "र": "r", "ल": "l", "व": "v", "ळ": "l",
  "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "d", "ढ़": "dh", "फ़": "f",
};
const DEV_DIGITS: Record<string, string> = {
  "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9",
};

const TEL_VOWELS: Record<string, string> = {
  "అ": "a", "ఆ": "aa", "ఇ": "i", "ఈ": "ee", "ఉ": "u", "ఊ": "oo", "ఋ": "ru",
  "ఎ": "e", "ఏ": "e", "ఐ": "ai", "ఒ": "o", "ఓ": "o", "ఔ": "au",
};
const TEL_MATRA: Record<string, string> = {
  "ా": "aa", "ి": "i", "ీ": "ee", "ు": "u", "ూ": "oo", "ృ": "ru",
  "ె": "e", "ే": "e", "ై": "ai", "ొ": "o", "ో": "o", "ౌ": "au",
};
const TEL_CONS: Record<string, string> = {
  "క": "k", "ఖ": "kh", "గ": "g", "ఘ": "gh", "ఙ": "n",
  "చ": "ch", "ఛ": "chh", "జ": "j", "ఝ": "jh", "ఞ": "n",
  "ట": "t", "ఠ": "th", "డ": "d", "ఢ": "dh", "ణ": "n",
  "త": "t", "థ": "th", "ద": "d", "ధ": "dh", "న": "n",
  "ప": "p", "ఫ": "ph", "బ": "b", "భ": "bh", "మ": "m",
  "య": "y", "ర": "r", "ల": "l", "వ": "v", "ళ": "l", "ఱ": "r",
  "శ": "sh", "ష": "sh", "స": "s", "హ": "h",
};
const TEL_DIGITS: Record<string, string> = {
  "౦": "0", "౧": "1", "౨": "2", "౩": "3", "౪": "4", "౫": "5", "౬": "6", "౭": "7", "౮": "8", "౯": "9",
};

function isDevanagari(char: string) {
  return char >= "\u0900" && char <= "\u097f";
}

function isTelugu(char: string) {
  return char >= "\u0c00" && char <= "\u0c7f";
}

export function hasIndicScript(text: string) {
  return [...text].some((char) => isDevanagari(char) || isTelugu(char));
}

export function romanizeReply(text: string) {
  if (!text || !hasIndicScript(text)) return text;
  let out = "";
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (isDevanagari(char)) {
      let end = index + 1;
      while (end < text.length && isDevanagari(text[end])) end += 1;
      out += romanizeDevanagari(text.slice(index, end));
      index = end;
      continue;
    }
    if (isTelugu(char)) {
      let end = index + 1;
      while (end < text.length && isTelugu(text[end])) end += 1;
      out += romanizeTelugu(text.slice(index, end));
      index = end;
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
}

function translateDigits(text: string, digits: Record<string, string>) {
  return [...text].map((char) => digits[char] ?? char).join("");
}

function romanizeDevanagari(text: string) {
  const cleaned = translateDigits(text, DEV_DIGITS).replaceAll("।", ".").replaceAll("॥", ".");
  return romanizeTokens(cleaned, (char) => isDevanagari(char) || char in DEV_MATRA || char === "\u094d", (token) =>
    DEV_WORDS[token] ?? walk(token, DEV_VOWELS, DEV_MATRA, DEV_CONS, "\u094d", { "\u0902": "n", "\u0901": "n", "\u0903": "h", "\u093c": "" }),
  );
}

function romanizeTelugu(text: string) {
  const cleaned = translateDigits(text, TEL_DIGITS).replaceAll("।", ".");
  return romanizeTokens(cleaned, (char) => isTelugu(char) || char in TEL_MATRA || char === "\u0c4d", (token) =>
    TEL_WORDS[token] ?? walk(token, TEL_VOWELS, TEL_MATRA, TEL_CONS, "\u0c4d", { "\u0c02": "m", "\u0c01": "m", "\u0c03": "h" }),
  );
}

function romanizeTokens(text: string, keep: (char: string) => boolean, convert: (token: string) => string) {
  const parts: string[] = [];
  let token = "";
  for (const char of text) {
    if (keep(char)) {
      token += char;
      continue;
    }
    if (token) {
      parts.push(convert(token));
      token = "";
    }
    parts.push(char);
  }
  if (token) parts.push(convert(token));
  return parts.join("");
}

function walk(
  token: string,
  vowels: Record<string, string>,
  matras: Record<string, string>,
  consonants: Record<string, string>,
  virama: string,
  marks: Record<string, string>,
) {
  const out: string[] = [];
  let index = 0;
  while (index < token.length) {
    const pair = token.slice(index, index + 2);
    let cons = "";
    if (pair in consonants) {
      cons = consonants[pair];
      index += 2;
    } else if (token[index] in consonants) {
      cons = consonants[token[index]];
      index += 1;
    } else if (token[index] in vowels) {
      out.push(vowels[token[index]]);
      index += 1;
      continue;
    } else if (token[index] in marks) {
      out.push(marks[token[index]]);
      index += 1;
      continue;
    } else {
      out.push(token[index]);
      index += 1;
      continue;
    }
    if (index < token.length && token[index] === virama) {
      out.push(cons);
      index += 1;
      continue;
    }
    if (index < token.length && token[index] in matras) {
      out.push(cons + matras[token[index]]);
      index += 1;
      continue;
    }
    out.push(cons + "a");
  }
  let word = out.join("");
  if (word.length > 2 && word.endsWith("a") && !"aeiou".includes(word[word.length - 2])) word = word.slice(0, -1);
  return word;
}
