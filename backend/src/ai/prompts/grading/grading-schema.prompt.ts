export function buildGradingSchemaSection(
  hasImages: boolean,
  nativeLanguage: string,
  targetLanguage: string,
): string {
  return `Return STRICT JSON format (no markdown formatting, no extra text):
{
  "overallScore": 85,
  "generalFeedback": "Overall feedback summary in ${nativeLanguage}, it must be constructive and pinpoint current weaknesses and strengths if any.",
  "handwrittenOcrText": ${hasImages ? '"Transcribed text if image was provided, else null"' : 'null'},
  "exercise1": {
    "score": 90,
    "corrections": [
      {
        "inputId": "0",
        "original": "<Student Mistake Substring>",
        "expected": "<Correct Form in ${targetLanguage}>",
        "explanation": "<Concise explanation in ${nativeLanguage}>",
        "errorType": "conjugation"
      }
    ],
    "feedback": "Feedback for Ex 1 in ${nativeLanguage}"
  },
  "exercise2": {
    "score": 100,
    "corrections": [],
    "feedback": "All answers are correct! Great work."
  },
  "exercise3": {
    "score": 80,
    "corrections": [
      {
        "inputId": "0",
        "original": "<Student Mistake Substring>",
        "expected": "<Correct Form in ${targetLanguage}>",
        "explanation": "<Concise explanation in ${nativeLanguage}>",
        "errorType": "grammar"
      }
    ],
    "feedback": "Feedback for Ex 3 in ${nativeLanguage}"
  }
}`;
}
