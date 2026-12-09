
import './LoginPopup.css'
import { useContext, useState } from 'react'
import { assets } from '../../assets/assets'
import { StoreContext } from '../../Context/StoreContext'
import axios from "axios"
import { useNavigate } from 'react-router-dom'


const LoginPopup = ({setShowLogin}) => {

    const {url,setToken,setUserRole} = useContext(StoreContext)
    const navigate = useNavigate();

    const [currentState, setCurrentState] = useState('Login');
    const [data,setData] = useState({
      name:"",
      email:"",
      password:""
    })
    const [error,setError] = useState("");

    const onChangeHandler = (event )=>{
      const name = event.target.name;
      const value = event.target.value;
      setData(data=>({...data,[name]:value}))
      setError("");
    }

    const onLogin = async (event)=>{
      event.preventDefault();

      const endpoint = currentState === "Login" ? "/api/user/login" : "/api/user/register";
      try {
        const response = await axios.post(url + endpoint, data);
        if (!response.data.success) {
          setError(response.data.message || "Could not complete the request.");
          return;
        }

        const role = response.data.role || "user";
        if (role !== "user" && role !== "ngo") {
          setError("This account must sign in through its dedicated dashboard.");
          return;
        }

        setToken(response.data.token);
        setUserRole(role);
        localStorage.setItem("token", response.data.token);
        localStorage.setItem("userRole", role);
        setShowLogin(false);
        if (role === "ngo") {
          navigate("/ngo/status");
        }
      } catch (requestError) {
        setError(requestError.response?.data?.message || "Could not complete the request.");
      }
    }


  return (
    <div className='login-popup'>
      <form onSubmit={onLogin} className="l-p-c">
        <div className="l-p-title">
            <h2>{currentState}</h2>
            <img onClick={()=>setShowLogin(false)} src={assets.cross_icon} alt="" className="" />
        </div>
        <div className="i-p-input">
            {currentState === "Login" ? null : <input name='name' onChange={onChangeHandler} value={data.name} type="text" placeholder='Enter your Name' required />}

           
            <input name='email' onChange={onChangeHandler} value={data.email} type="email" placeholder='Enter your Email' required/>
            <input name='password' onChange={onChangeHandler} value={data.password} type="password" placeholder='Password' required/>
        </div>
        <button type='submit'>{currentState === "Sign up" ? "Create Account" : "Login"}</button>
        <div className="l-p-cond">
            <input type="checkbox" required/>
            <p>I agree to the Terms of Service and Privacy Policy</p>
        </div>
        {error && <p className="login-popup-error" role="alert">{error}</p>}
        {currentState === "Login"
          ? <p>Create a new account? <span onClick={()=>setCurrentState("Sign up")}>Click here</span></p>
          : <p>Already have an account? <span onClick={()=>setCurrentState("Login")}>Login here</span></p>}
        <p className="ngo-register-link">
          Register an NGO? <span onClick={() => {
            setShowLogin(false);
            navigate("/ngo/register");
          }}>Apply here</span>
        </p>
      </form>
    </div>
  )
}

export default LoginPopup
