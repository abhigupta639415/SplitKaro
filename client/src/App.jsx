import { Routes, Route, Link } from 'react-router-dom';
import Home from './pages/Home.jsx';
import NewGroup from './pages/NewGroup.jsx';
import JoinGroup from './pages/JoinGroup.jsx';
import GroupPage from './pages/GroupPage.jsx';
import ExpenseForm from './pages/ExpenseForm.jsx';
import SettleForm from './pages/SettleForm.jsx';
import { Empty, Page, Toaster, TopBar } from './components/ui.jsx';

export default function App() {
  return (
    <>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/new" element={<NewGroup />} />
      <Route path="/join" element={<JoinGroup />} />
      <Route path="/join/:code" element={<JoinGroup />} />
      <Route path="/g/:groupId" element={<GroupPage />} />
      <Route path="/g/:groupId/expense/new" element={<ExpenseForm />} />
      <Route path="/g/:groupId/expense/:expenseId" element={<ExpenseForm />} />
      <Route path="/g/:groupId/settle" element={<SettleForm />} />
      <Route
        path="*"
        element={
          <>
            <TopBar title="SplitKaro" back="/" />
            <Page>
              <Empty
                title="This page doesn't exist"
                action={
                  <Link className="btn btn-primary" to="/">
                    Go to your groups
                  </Link>
                }
              >
                The link may be broken, or the group was removed from this device.
              </Empty>
            </Page>
          </>
        }
      />
    </Routes>
    <Toaster />
    </>
  );
}
