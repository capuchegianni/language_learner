import axios from 'axios';
import {
  AdminUser,
  BanUserPayload,
  DashboardStats,
  Lesson,
  LessonAttempt,
  Rule,
  RuleProposalsResponse,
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

  // Rule Proposals & Rule Generation
  async getRuleProposals(options?: { refresh?: boolean }): Promise<RuleProposalsResponse> {
    const params = new URLSearchParams();
    if (options?.refresh) params.append('refresh', 'true');
    const query = params.toString();
    const res = await axios.get(`${API_BASE}/rules/proposals${query ? `?${query}` : ''}`);
    return res.data;
  },

  // Replace Single Proposal
  async replaceProposal(index: number): Promise<RuleProposalsResponse> {
    const res = await axios.post(`${API_BASE}/rules/proposals/replace`, { index });
    return res.data;
  },

  async generateRule(title: string): Promise<Rule> {
    const res = await axios.post(`${API_BASE}/rules/generate`, { title });
    return res.data;
  },

  // Lesson Generation
  async generateLesson(dto: {
    ruleId: string;
    isReview?: boolean;
    wordsCount?: number;
  }): Promise<Lesson> {
    const res = await axios.post(`${API_BASE}/lessons/generate`, dto);
    return res.data;
  },

  // Attempt Lifecycle & Submission
  async startOrResumeAttempt(lessonId: string): Promise<LessonAttempt> {
    const res = await axios.post(`${API_BASE}/lessons/${lessonId}/attempts`);
    return res.data;
  },

  async submitAttempt(
    lessonId: string,
    attemptNumber: number,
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

    const res = await axios.post(
      `${API_BASE}/lessons/${lessonId}/attempts/${attemptNumber}/submit`,
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      },
    );
    return res.data;
  },

  async deleteAttempt(
    lessonId: string,
    attemptNumber: number,
  ): Promise<{ deletedLesson: boolean; deletedAttemptNumber: number; lessonId: string }> {
    const res = await axios.delete(
      `${API_BASE}/lessons/${lessonId}/attempts/${attemptNumber}`,
    );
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

  async deleteLesson(
    id: string,
    deleteAssociatedWords = false,
    deleteAssociatedRule = false,
  ): Promise<void> {
    const params: Record<string, boolean> = {};
    if (deleteAssociatedWords) params.deleteAssociatedWords = true;
    if (deleteAssociatedRule) params.deleteAssociatedRule = true;
    await axios.delete(`${API_BASE}/lessons/${id}`, {
      params: Object.keys(params).length > 0 ? params : undefined,
    });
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

  async deleteRule(
    id: string,
    options?: {
      deleteAssociatedLessons?: boolean;
      deleteAssociatedWords?: boolean;
    },
  ): Promise<void> {
    const params: Record<string, boolean> = {};
    if (options?.deleteAssociatedLessons) {
      params.deleteAssociatedLessons = true;
    }
    if (options?.deleteAssociatedWords) {
      params.deleteAssociatedWords = true;
    }
    await axios.delete(`${API_BASE}/rules/${id}`, {
      params: Object.keys(params).length > 0 ? params : undefined,
    });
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

  async importData(data: unknown): Promise<void> {
    const res = await axios.post(`${API_BASE}/settings/import`, data);
    return res.data;
  },

  async exportData(include: { settings?: boolean; words?: boolean; rules?: boolean; lessons?: boolean }): Promise<unknown> {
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


