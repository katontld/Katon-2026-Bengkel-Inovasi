import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import History from './pages/History';
import Calibration from './pages/Calibration';
import FirmwareUpdates from './pages/FirmwareUpdates';
import './index.css';

function App() {
  return (
    <Router>
      <Layout userRole="admin">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/history" element={<History />} />
          <Route path="/calibration" element={<Calibration />} />
          <Route path="/firmware" element={<FirmwareUpdates />} />
          <Route path="/settings" element={<Navigate to="/" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </Layout>
    </Router>
  );
}

export default App;
