import { Toaster } from "@/components/ui/toaster";
import { BrowserRouter as Router, Route, Routes } from "react-router-dom";
import Home from "@/pages/Home";
import Offers from "@/pages/Offers";
import Account from "@/pages/Account";
import Login from "@/pages/Login";
import AccountRecovery from "@/pages/AccountRecovery";
import CheckoutReturn from "@/pages/CheckoutReturn";
import CardDefinitions from "@/pages/CardDefinitions";
import PageNotFound from "@/lib/PageNotFound";
import { AuthProvider } from "@/lib/AuthContext";

function App() {
  return (
    <AuthProvider>
      <Router basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/offers" element={<Offers />} />
          <Route path="/account" element={<Account />} />
          <Route path="/login" element={<Login />} />
          <Route path="/account-recovery" element={<AccountRecovery />} />
          <Route path="/checkout/return" element={<CheckoutReturn />} />
          <Route path="/definitions" element={<CardDefinitions />} />
          <Route path="*" element={<PageNotFound />} />
        </Routes>
      </Router>
      <Toaster />
    </AuthProvider>
  );
}

export default App;
