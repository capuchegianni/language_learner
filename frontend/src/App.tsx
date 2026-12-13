import React from 'react';
import { Routes, Route } from 'react-router-dom';
import { Layout } from './components/Layout';
import {
  Dashboard,
  AttemptWorkspace,
  AttemptResult,
  LessonHistory,
  Login,
  NewLesson,
  RuleBank,
  Settings,
  WordBank,
  Admin,
} from "./pages";
import { useAuth } from './contexts/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';

export const App: React.FC = () => {
  const { user } = useAuth();

  return (
    <Layout isAuthenticated={!!user}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/lessons/new" element={<ProtectedRoute><NewLesson /></ProtectedRoute>} />
        <Route path="/lessons/:id/attempts/:attemptNumber" element={<ProtectedRoute><AttemptWorkspace /></ProtectedRoute>} />
        <Route path="/lessons/:id/attempts/:attemptNumber/result" element={<ProtectedRoute><AttemptResult /></ProtectedRoute>} />
        <Route path="/history" element={<ProtectedRoute><LessonHistory /></ProtectedRoute>} />
        <Route path="/words" element={<ProtectedRoute><WordBank /></ProtectedRoute>} />
        <Route path="/rules" element={<ProtectedRoute><RuleBank /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute adminOnly><Admin /></ProtectedRoute>} />
      </Routes>
    </Layout>
  );
};

export default App;
