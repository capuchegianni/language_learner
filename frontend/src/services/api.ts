import axios from 'axios';
import {
  AdminUser,
  BanUserPayload,
  DashboardStats,
  Lesson,
  ProposedRule,
  Rule,
  Settings,
  SettingsUpdatePayload,
  UsageInfo,
  UserAiRestriction,
  UserSubmission,
  Word,
} from '../types';

const BACKEND_URL = (import.meta.env?.VITE_BACKEND_URL || '').replace(/\/+$/, '');

export const API_BASE = import.meta.env?.DEV
  ? '/api'
  : `${BACKEND_URL}/api`;

// Ensure cookies are sent with every request (needed for session auth)
axios.defaults.withCredentials = true;


export interface ExerciseSubmissionPayload {
  exerciseNumber: number;
  submission: UserSubmission;
}

export const api = {
  // Stats
  async getDashboardStats(): Promise<DashboardStats> {
    const res = await axios.get(`${API_BASE}/lessons/stats`);
    return res.data;
  },

  // Rule Proposals
  async getRuleProposals(options?: { refresh?: boolean }): Promise<{
    proposedNewRules: ProposedRule[];
    reviewRuleOption: { id: string; title: string; explanation: string } | null;
    totalKnownWords: number;
    totalKnownRules: number;
  }> {
    const params = new URLSearchParams();
    if (options?.refresh) params.append('refresh', 'true');
    const res = await axios.get(`${API_BASE}/lessons/propose-rules?${params.toString()}`);
    return res.data;
  },

  // Replace Single Proposal
  async replaceProposal(index: number): Promise<{
    proposedNewRules: ProposedRule[];
    reviewRuleOption: { id: string; title: string; explanation: string } | null;
    totalKnownWords: number;
    totalKnownRules: number;
  }> {
    const res = await axios.post(`${API_BASE}/lessons/propose-rules/replace`, { index });
    return res.data;
  },

  // Lesson Generation
  async generateLesson(dto: {
    ruleTitle: string;
    wordsCount?: number;
    isReview?: boolean;
  }): Promise<Lesson> {
    const res = await axios.post(`${API_BASE}/lessons/generate`, dto);
    return res.data;
  },

  // Exercise Submission with Text or Handwritten Images
  async submitLesson(
    lessonId: string,
    payload: { exercises: ExerciseSubmissionPayload[] },
    imageFiles?: File[] | null,
  ): Promise<Lesson> {
    const formData = new FormData();
    formData.append('exercises', JSON.stringify(payload.exercises));

    if (imageFiles && imageFiles.length > 0) {
      imageFiles.forEach((file) => {
        formData.append('images', file);
      });
    }

    const res = await axios.post(`${API_BASE}/lessons/${lessonId}/submit`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  // Lessons History
  async getLessons(params?: { status?: string; q?: string }): Promise<Lesson[]> {
    const res = await axios.get(`${API_BASE}/lessons`, { params });
    return res.data;
  },

  async getLessonById(id: string): Promise<Lesson> {
    const res = await axios.get(`${API_BASE}/lessons/${id}`);
    return res.data;
  },

  async deleteLesson(id: string): Promise<void> {
    await axios.delete(`${API_BASE}/lessons/${id}`);
  },

  // Vocabulary Bank
  async getWords(query?: string): Promise<Word[]> {
    const res = await axios.get(`${API_BASE}/vocabulary`, {
      params: { q: query },
    });
    return res.data;
  },

  async createWord(data: Omit<Word, 'id' | 'createdAt'>): Promise<Word> {
    const res = await axios.post(`${API_BASE}/vocabulary`, data);
    return res.data;
  },

  async updateWord(id: string, data: Partial<Word>): Promise<Word> {
    const res = await axios.put(`${API_BASE}/vocabulary/${id}`, data);
    return res.data;
  },

  async deleteWord(id: string): Promise<void> {
    await axios.delete(`${API_BASE}/vocabulary/${id}`);
  },

  getTtsAudioUrl(text: string, lang: string): string {
    const params = new URLSearchParams({ text, lang });
    return `${API_BASE}/tts?${params.toString()}`;
  },

  // Rule Bank
  async getRules(query?: string): Promise<Rule[]> {
    const res = await axios.get(`${API_BASE}/rules`, {
      params: { q: query },
    });
    return res.data;
  },

  async createRule(data: Omit<Rule, 'id' | 'createdAt'>): Promise<Rule> {
    const res = await axios.post(`${API_BASE}/rules`, data);
    return res.data;
  },

  async updateRule(id: string, data: Partial<Rule>): Promise<Rule> {
    const res = await axios.put(`${API_BASE}/rules/${id}`, data);
    return res.data;
  },

  async deleteRule(id: string): Promise<void> {
    await axios.delete(`${API_BASE}/rules/${id}`);
  },

  // Settings
  async getSettings(): Promise<Settings> {
    const res = await axios.get(`${API_BASE}/settings`);
    return res.data;
  },

  async getUsage(): Promise<UsageInfo> {
    const res = await axios.get(`${API_BASE}/settings/usage`);
    return res.data;
  },

  async updateSettings(settings: SettingsUpdatePayload): Promise<Settings> {
    const res = await axios.post(`${API_BASE}/settings`, settings);
    return res.data;
  },

  async importData(data: any): Promise<void> {
    const res = await axios.post(`${API_BASE}/settings/import`, data);
    return res.data;
  },

  async exportData(include: { settings?: boolean; words?: boolean; rules?: boolean; lessons?: boolean }): Promise<any> {
    const params = new URLSearchParams();
    if (include.settings) params.set('settings', 'true');
    if (include.words) params.set('words', 'true');
    if (include.rules) params.set('rules', 'true');
    if (include.lessons) params.set('lessons', 'true');
    const res = await axios.get(`${API_BASE}/settings/export?${params.toString()}`);
    return res.data;
  },

  async resetData(include: { settings?: boolean; words?: boolean; rules?: boolean; lessons?: boolean }): Promise<{ success: boolean; message: string; resetItems: string[] }> {
    const res = await axios.post(`${API_BASE}/settings/reset`, include);
    return res.data;
  },

  async deleteAccount(): Promise<{ success: boolean; message: string }> {
    const res = await axios.delete(`${API_BASE}/auth/account`);
    return res.data;
  },

  // Admin
  async getAdminUsers(query?: string): Promise<AdminUser[]> {
    const res = await axios.get(`${API_BASE}/admin/users`, {
      params: { q: query },
    });
    return res.data;
  },

  async updateUserPlan(userId: string, plan: 'FREE' | 'PREMIUM'): Promise<AdminUser> {
    const res = await axios.patch(`${API_BASE}/admin/users/${userId}/plan`, { plan });
    return res.data;
  },

  async banUser(
    userId: string,
    data: BanUserPayload,
  ): Promise<{ success: boolean; restriction: UserAiRestriction }> {
    const res = await axios.post(`${API_BASE}/admin/users/${userId}/ban`, data);
    return res.data;
  },

  async unblockUser(userId: string): Promise<{ success: boolean; message: string }> {
    const res = await axios.post(`${API_BASE}/admin/users/${userId}/unblock`);
    return res.data;
  },
};


