"""Turn Hindi or Telugu script in Genie replies into Roman Hinglish / Telugu+English."""

DEV_WORDS = {
    "इडली": "idli", "इडलि": "idli", "चाहिए": "chahiye", "हाँ": "haan", "हां": "haan",
    "नहीं": "nahi", "क्या": "kya", "है": "hai", "हैं": "hain", "करो": "karo",
    "कर": "kar", "दो": "do", "ठीक": "theek", "अच्छा": "achha", "बजट": "budget",
    "के": "ke", "अंदर": "andar", "में": "mein", "और": "aur", "एक": "ek",
    "दोस्त": "dost", "खाना": "khana", "ऑर्डर": "order", "आर्डर": "order",
    "कन्फर्म": "confirm", "प्लीज": "please", "मेरा": "mera", "मेरी": "meri",
    "आप": "aap", "आपके": "aapke", "तुम": "tum", "यह": "yeh", "वह": "woh", "से": "se",
    "को": "ko", "का": "ka", "की": "ki", "पर": "par", "लिए": "liye", "मैं": "main",
    "रहा": "raha", "रही": "rahi", "हूँ": "hoon", "हूं": "hoon", "ढूंढ": "dhoondh",
}

TEL_WORDS = {
    "ఇడ్లీ": "idli", "కావాలి": "kavali", "లోపు": "lopu", "అవును": "avunu",
    "చెయ్యి": "cheyyi", "చేయి": "cheyyi", "బడ్జెట్": "budget", "ఆర్డర్": "order",
    "కన్ఫర్మ్": "confirm", "సరే": "sare", "బాగుంది": "bagundi", "నాకు": "naaku",
    "ఇంకొకటి": "inkokati", "రెండు": "rendu", "చెయ్యాలా": "cheyyala",
}

DEV_VOWELS = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri",
    "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ऍ": "e",
}
DEV_MATRA = {
    "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri",
    "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e",
}
DEV_CONS = {
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n",
    "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
    "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
    "य": "y", "र": "r", "ल": "l", "व": "v", "ळ": "l",
    "श": "sh", "ष": "sh", "स": "s", "ह": "h",
    "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "d", "ढ़": "dh", "फ़": "f",
}
DEV_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

TEL_VOWELS = {
    "అ": "a", "ఆ": "aa", "ఇ": "i", "ఈ": "ee", "ఉ": "u", "ఊ": "oo", "ఋ": "ru",
    "ఎ": "e", "ఏ": "e", "ఐ": "ai", "ఒ": "o", "ఓ": "o", "ఔ": "au",
}
TEL_MATRA = {
    "ా": "aa", "ి": "i", "ీ": "ee", "ు": "u", "ూ": "oo", "ృ": "ru",
    "ె": "e", "ే": "e", "ై": "ai", "ొ": "o", "ో": "o", "ౌ": "au",
}
TEL_CONS = {
    "క": "k", "ఖ": "kh", "గ": "g", "ఘ": "gh", "ఙ": "n",
    "చ": "ch", "ఛ": "chh", "జ": "j", "ఝ": "jh", "ఞ": "n",
    "ట": "t", "ఠ": "th", "డ": "d", "ఢ": "dh", "ణ": "n",
    "త": "t", "థ": "th", "ద": "d", "ధ": "dh", "న": "n",
    "ప": "p", "ఫ": "ph", "బ": "b", "భ": "bh", "మ": "m",
    "య": "y", "ర": "r", "ల": "l", "వ": "v", "ళ": "l", "ఱ": "r",
    "శ": "sh", "ష": "sh", "స": "s", "హ": "h",
}
TEL_DIGITS = str.maketrans("౦౧౨౩౪౫౬౭౮౯", "0123456789")


def has_indic_script(text: str) -> bool:
    return any(_is_devanagari(ch) or _is_telugu(ch) for ch in text)


def romanize_reply(text: str) -> str:
    if not text or not has_indic_script(text):
        return text
    out = []
    index = 0
    while index < len(text):
        char = text[index]
        if _is_devanagari(char):
            end = index + 1
            while end < len(text) and _is_devanagari(text[end]):
                end += 1
            out.append(_romanize_devanagari(text[index:end]))
            index = end
            continue
        if _is_telugu(char):
            end = index + 1
            while end < len(text) and _is_telugu(text[end]):
                end += 1
            out.append(_romanize_telugu(text[index:end]))
            index = end
            continue
        out.append(char)
        index += 1
    return "".join(out)


class ReplyRomanizer:
    """Hold a trailing Indic cluster so matras are not split across stream chunks."""

    def __init__(self):
        self.hold = ""

    def feed(self, chunk: str) -> str:
        self.hold += chunk or ""
        cut = len(self.hold)
        while cut > 0 and _holds_cluster(self.hold[cut - 1]):
            cut -= 1
        ready, self.hold = self.hold[:cut], self.hold[cut:]
        return romanize_reply(ready) if ready else ""

    def flush(self) -> str:
        ready, self.hold = self.hold, ""
        return romanize_reply(ready) if ready else ""


def _holds_cluster(char: str) -> bool:
    return _is_devanagari(char) or _is_telugu(char) or char in {"\u094d", "\u0c4d", "\u093c", "\u200c", "\u200d"}


def _is_devanagari(char: str) -> bool:
    return "\u0900" <= char <= "\u097f"


def _is_telugu(char: str) -> bool:
    return "\u0c00" <= char <= "\u0c7f"


def _romanize_devanagari(text: str) -> str:
    text = text.translate(DEV_DIGITS).replace("।", ".").replace("॥", ".")
    parts = []
    token = ""
    for char in text:
        if _is_devanagari(char) or char in DEV_MATRA or char == "\u094d":
            token += char
            continue
        if token:
            parts.append(_dev_token(token))
            token = ""
        parts.append(char)
    if token:
        parts.append(_dev_token(token))
    return "".join(parts)


def _romanize_telugu(text: str) -> str:
    text = text.translate(TEL_DIGITS).replace("।", ".")
    parts = []
    token = ""
    for char in text:
        if _is_telugu(char) or char in TEL_MATRA or char == "\u0c4d":
            token += char
            continue
        if token:
            parts.append(_tel_token(token))
            token = ""
        parts.append(char)
    if token:
        parts.append(_tel_token(token))
    return "".join(parts)


def _dev_token(token: str) -> str:
    if token in DEV_WORDS:
        return DEV_WORDS[token]
    return _walk(token, DEV_VOWELS, DEV_MATRA, DEV_CONS, "\u094d", {"\u0902": "n", "\u0901": "n", "\u0903": "h", "\u093c": ""})


def _tel_token(token: str) -> str:
    if token in TEL_WORDS:
        return TEL_WORDS[token]
    return _walk(token, TEL_VOWELS, TEL_MATRA, TEL_CONS, "\u0c4d", {"\u0c02": "m", "\u0c01": "m", "\u0c03": "h"})


def _walk(token: str, vowels: dict, matras: dict, consonants: dict, virama: str, marks: dict) -> str:
    out = []
    index = 0
    length = len(token)
    while index < length:
        pair = token[index:index + 2]
        if pair in consonants:
            cons = consonants[pair]
            index += 2
        elif token[index] in consonants:
            cons = consonants[token[index]]
            index += 1
        elif token[index] in vowels:
            out.append(vowels[token[index]])
            index += 1
            continue
        elif token[index] in marks:
            out.append(marks[token[index]])
            index += 1
            continue
        else:
            out.append(token[index])
            index += 1
            continue
        if index < length and token[index] == virama:
            out.append(cons)
            index += 1
            continue
        if index < length and token[index] in matras:
            out.append(cons + matras[token[index]])
            index += 1
            continue
        out.append(cons + "a")
    word = "".join(out)
    if len(word) > 2 and word.endswith("a") and word[-2] not in "aeiou":
        word = word[:-1]
    return word
