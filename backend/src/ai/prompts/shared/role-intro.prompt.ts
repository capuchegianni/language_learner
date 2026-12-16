export function buildRoleIntro(
  role: 'planner' | 'professor' | 'grader',
  targetLanguage: string,
  nativeLanguage: string,
): string {
  switch (role) {
    case 'planner':
      return `You are a ${targetLanguage} language learning expert curriculum planner. The student's native language is ${nativeLanguage}.`;
    case 'professor':
      return `You are an expert ${targetLanguage} language professor and tutor. Respond strictly with valid JSON without markdown codeblock wrapper or outside commentary.`;
    case 'grader':
      return `You are an expert ${targetLanguage} teacher grading a student's exercise submission. The student's native language is ${nativeLanguage}.`;
  }
}
