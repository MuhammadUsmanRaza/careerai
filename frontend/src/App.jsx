import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import RequireAuth, { GuestOnly } from "./components/RequireAuth";
import AppLayout from "./components/layout/AppLayout";
import { AuthProvider } from "./context/AuthContext";
import { UiProvider } from "./context/UiContext";

import Landing from "./pages/Landing";
import NotFound from "./pages/NotFound";
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import Dashboard from "./pages/student/Dashboard";
import Profile from "./pages/student/Profile";
import ResumeUpload from "./pages/resume/ResumeUpload";
import ResumeResult from "./pages/resume/ResumeResult";
import BuilderIndex from "./pages/builder/BuilderIndex";
import BuilderNew from "./pages/builder/BuilderNew";
import BuilderEdit from "./pages/builder/BuilderEdit";
import InterviewSetup from "./pages/interview/InterviewSetup";
import InterviewChat from "./pages/interview/InterviewChat";
import InterviewResults from "./pages/interview/InterviewResults";
import CareerGuidance from "./pages/career/CareerGuidance";
import Roadmaps from "./pages/career/Roadmaps";
import RoadmapView from "./pages/career/RoadmapView";
import JobList from "./pages/jobs/JobList";
import JobDetail from "./pages/jobs/JobDetail";
import SkillGap from "./pages/jobs/SkillGap";
import AdminDashboard from "./pages/admin/AdminDashboard";
import Users from "./pages/admin/Users";
import UserDetail from "./pages/admin/UserDetail";
import Activity from "./pages/admin/Activity";
import AdminJobs from "./pages/admin/AdminJobs";
import JobForm from "./pages/admin/JobForm";
import Skills from "./pages/admin/Skills";

/** /interview/:id → the chat (which forwards finished interviews to their results). */
function InterviewRedirect() {
  const { id } = useParams();
  return <Navigate to={`/interview/${id}/chat`} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <UiProvider>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
            <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />

            <Route element={<RequireAuth role="student"><AppLayout /></RequireAuth>}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/resume" element={<ResumeUpload />} />
              <Route path="/resume/:id" element={<ResumeResult />} />
              <Route path="/builder" element={<BuilderIndex />} />
              <Route path="/builder/new" element={<BuilderNew />} />
              <Route path="/builder/:id/edit" element={<BuilderEdit />} />
              <Route path="/interview" element={<InterviewSetup />} />
              <Route path="/interview/:id" element={<InterviewRedirect />} />
              <Route path="/interview/:id/chat" element={<InterviewChat />} />
              <Route path="/interview/:id/results" element={<InterviewResults />} />
              <Route path="/career" element={<CareerGuidance />} />
              <Route path="/career/roadmaps" element={<Roadmaps />} />
              <Route path="/career/roadmaps/:id" element={<RoadmapView />} />
              <Route path="/jobs" element={<JobList />} />
              <Route path="/jobs/skill-gap" element={<SkillGap />} />
              <Route path="/jobs/:id" element={<JobDetail />} />
            </Route>

            <Route element={<RequireAuth role="admin"><AppLayout /></RequireAuth>}>
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/users" element={<Users />} />
              <Route path="/admin/users/:id" element={<UserDetail />} />
              <Route path="/admin/activity" element={<Activity />} />
              <Route path="/admin/jobs" element={<AdminJobs />} />
              <Route path="/admin/jobs/new" element={<JobForm />} />
              <Route path="/admin/jobs/:id/edit" element={<JobForm />} />
              <Route path="/admin/skills" element={<Skills />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
        </UiProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
