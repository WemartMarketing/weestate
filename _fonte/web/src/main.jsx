import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import './styles.css';
import { SessionProvider } from './lib/session.jsx';
import SiteLayout from './components/SiteLayout.jsx';
import Explore from './pages/Explore.jsx';
import { NotFound } from './pages/Misc.jsx';
import { Entrar, Cadastro } from './pages/Auth.jsx';

const Development = lazy(() => import('./pages/Development.jsx'));
const Login = lazy(() => import('./pages/Login.jsx'));
const Invite = lazy(() => import('./pages/Invite.jsx'));
const Tenant = lazy(() => import('./pages/Tenant.jsx'));
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout.jsx'));
const Dashboard = lazy(() => import('./pages/admin/Dashboard.jsx'));
const DevList = lazy(() => import('./pages/admin/DevList.jsx'));
const DevEdit = lazy(() => import('./pages/admin/DevEdit.jsx'));
const Import = lazy(() => import('./pages/admin/Import.jsx'));
const Sync = lazy(() => import('./pages/admin/Sync.jsx'));
const UsersPage = lazy(() => import('./pages/admin/UsersPage.jsx'));
const Audit = lazy(() => import('./pages/admin/Audit.jsx'));

// Módulos nomeados carregados sob demanda.
const named = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));
const broker = () => import('./pages/Broker.jsx');
const misc = () => import('./pages/Misc.jsx');
const mgr = () => import('./pages/manager/Manager.jsx');
const mst = () => import('./pages/master/Master.jsx');
const ops = () => import('./pages/master/MasterOps.jsx');
const Home = named(broker, 'Home');
const Favorites = named(broker, 'Favorites');
const Compare = named(broker, 'Compare');
const Materials = named(broker, 'Materials');
const Profile = named(broker, 'Profile');
const News = named(misc, 'News');
const Legal = named(misc, 'Legal');
const ManagerLayout = named(mgr, 'ManagerLayout');
const ManagerOverview = named(mgr, 'ManagerOverview');
const ManagerTeams = named(mgr, 'ManagerTeams');
const ManagerMembers = named(mgr, 'ManagerMembers');
const ManagerInvites = named(mgr, 'ManagerInvites');
const ManagerReports = named(mgr, 'ManagerReports');
const ManagerSubscription = named(mgr, 'ManagerSubscription');
const MasterLayout = named(mst, 'MasterLayout');
const MasterOverview = named(mst, 'MasterOverview');
const MasterDevelopers = named(mst, 'MasterDevelopers');
const MasterOrganizations = named(mst, 'MasterOrganizations');
const MasterManagers = named(mst, 'MasterManagers');
const MasterTeams = named(mst, 'MasterTeams');
const MasterBrokers = named(mst, 'MasterBrokers');
const MasterMaterials = named(ops, 'MasterMaterials');
const MasterSubscriptions = named(ops, 'MasterSubscriptions');
const MasterFinance = named(ops, 'MasterFinance');
const MasterIntegrations = named(ops, 'MasterIntegrations');
const MasterReports = named(ops, 'MasterReports');
const MasterAudit = named(ops, 'MasterAudit');
const MasterSettings = named(ops, 'MasterSettings');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <Suspense fallback={null}>
          <Routes>
            <Route path=":tenant/entrar" element={<Login />} />
            <Route path=":tenant/convite/:token" element={<Invite />} />
            <Route element={<SiteLayout />}>
              <Route index element={<Explore />} />
              <Route path="empreendimentos/:slug" element={<Development />} />
              <Route path="entrar" element={<Entrar />} />
              <Route path="cadastro" element={<Cadastro />} />
              <Route path="inicio" element={<Home />} />
              <Route path="favoritos" element={<Favorites />} />
              <Route path="comparar" element={<Compare />} />
              <Route path="materiais" element={<Materials />} />
              <Route path="novidades" element={<News />} />
              <Route path="perfil" element={<Profile />} />
              <Route path="termos" element={<Legal kind="termos" />} />
              <Route path="privacidade" element={<Legal kind="privacidade" />} />
              <Route path=":tenant" element={<Tenant />} />
              <Route path="*" element={<NotFound />} />
            </Route>
            <Route path="gestor" element={<ManagerLayout />}>
              <Route index element={<ManagerOverview />} />
              <Route path="equipes" element={<ManagerTeams />} />
              <Route path="corretores" element={<ManagerMembers />} />
              <Route path="convites" element={<ManagerInvites />} />
              <Route path="relatorios" element={<ManagerReports />} />
              <Route path="assinatura" element={<ManagerSubscription />} />
              <Route path="*" element={<NotFound />} />
            </Route>
            <Route path="master" element={<MasterLayout />}>
              <Route index element={<MasterOverview />} />
              <Route path="construtoras" element={<MasterDevelopers />} />
              <Route path="organizacoes" element={<MasterOrganizations />} />
              <Route path="gerentes" element={<MasterManagers />} />
              <Route path="equipes" element={<MasterTeams />} />
              <Route path="corretores" element={<MasterBrokers />} />
              <Route path="materiais" element={<MasterMaterials />} />
              <Route path="assinaturas" element={<MasterSubscriptions />} />
              <Route path="financeiro" element={<MasterFinance />} />
              <Route path="integracoes" element={<MasterIntegrations />} />
              <Route path="relatorios" element={<MasterReports />} />
              <Route path="auditoria" element={<MasterAudit />} />
              <Route path="configuracoes" element={<MasterSettings />} />
              <Route path="*" element={<NotFound />} />
            </Route>
            <Route path="admin" element={<AdminLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="empreendimentos" element={<DevList />} />
              <Route path="empreendimentos/:id" element={<DevEdit />} />
              <Route path="importar" element={<Import />} />
              <Route path="sincronizacao" element={<Sync />} />
              <Route path="historico" element={<Audit />} />
              <Route path="usuarios" element={<UsersPage />} />
            </Route>
          </Routes>
        </Suspense>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>
);
