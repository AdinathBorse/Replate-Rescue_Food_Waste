import React from 'react'


import Navbar from './components/Navbar/Navbar'
import { Route, Routes } from 'react-router-dom'
import Home from './pages/Home/Home';
import Cart from './pages/Cart/Cart';
import PlaceOrder from './pages/PlaceOrder/PlaceOrder';
import Footer from './components/Footer/Footer';
import { useState } from 'react';
import LoginPopup from './components/LoginPopup/LoginPopup';
import Verify from './pages/verify/verify';
import MyOrders from './pages/MyOrders/MyOrders';
import NGORegister from './pages/NGORegister/NGORegister';
import NGOStatus from './pages/NGOStatus/NGOStatus';
import NGODashboard from './pages/NGODashboard/NGODashboard';
import { Navigate } from 'react-router-dom';
import { useContext } from 'react';
import { useEffect } from 'react';
import { StoreContext } from './Context/StoreContext';

const RoleProtectedRoute = ({token, userRole, requiredRole, children}) => {
  if (!token || userRole !== requiredRole) {
    return <Navigate to="/" replace />;
  }
  return children;
};

const NGOProtectedRoute = ({token, userRole, setShowLogin, children}) => {
  useEffect(() => {
    if (!token) setShowLogin(true);
  }, [token, setShowLogin]);

  if (!token || userRole !== "ngo") {
    return <Navigate to="/" replace />;
  }
  return children;
};

const App = () => {

  const [showLogin, setShowLogin] = useState(false);
  const {token, userRole} = useContext(StoreContext);
  return (
    <>
    {showLogin?<LoginPopup setShowLogin={setShowLogin}/>:<></>}
      <div className='app'>
        <Navbar setShowLogin={setShowLogin}/>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/Cart" element={<RoleProtectedRoute token={token} userRole={userRole} requiredRole="user"><Cart /></RoleProtectedRoute>} />
          <Route path="/Order" element={<RoleProtectedRoute token={token} userRole={userRole} requiredRole="user"><PlaceOrder /></RoleProtectedRoute>} />
          <Route path='/verify' element={<Verify/>} />
          <Route path='/myorders' element={<RoleProtectedRoute token={token} userRole={userRole} requiredRole="user"><MyOrders/></RoleProtectedRoute>} />
          <Route path="/ngo/register" element={token && userRole === "ngo"
            ? <Navigate to="/ngo/status" replace />
            : <NGORegister setShowLogin={setShowLogin} />} />
          <Route path="/ngo/status" element={<NGOProtectedRoute token={token} userRole={userRole} setShowLogin={setShowLogin}><NGOStatus /></NGOProtectedRoute>} />
          <Route path="/ngo/*" element={<NGOProtectedRoute token={token} userRole={userRole} setShowLogin={setShowLogin}><NGODashboard /></NGOProtectedRoute>} />
        </Routes>
      </div>
      <Footer />
    </>
  )
}

export default App
