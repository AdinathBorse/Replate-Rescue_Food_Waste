import React, { useCallback, useContext, useEffect, useState } from 'react'
import './Verify.css'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { StoreContext } from '../../Context/StoreContext';
import axios from 'axios';

const Verify = () => {
    const [searchParams] = useSearchParams();
    const orderId = searchParams.get("orderId");
    const sessionId = searchParams.get("session_id");
    const cancelled = searchParams.get("cancelled") === "true";
    const {url, token} = useContext(StoreContext);
    const navigate = useNavigate();
    const [errorMessage, setErrorMessage] = useState("");
    const [isVerifying, setIsVerifying] = useState(true);

    const verifyPayment = useCallback(async () => {
        if (cancelled) {
            navigate("/", { replace: true });
            return;
        }

        if (!orderId) {
            setErrorMessage("Checkout returned without an order ID. Check My Orders before trying again.");
            setIsVerifying(false);
            return;
        }

        const authToken = token || localStorage.getItem("token") || "";
        if (!authToken) {
            setErrorMessage("Sign in with the customer account used for checkout, then retry payment verification.");
            setIsVerifying(false);
            return;
        }

        setIsVerifying(true);
        setErrorMessage("");
        try {
            const response = await axios.post(
                url+"/api/order/verify",
                sessionId ? {orderId,sessionId} : {orderId},
                {headers:{token: authToken}}
            );
            if (response.data.success) {
                navigate("/myorders", { replace: true });
            } else {
                setErrorMessage(response.data.message || "Payment could not be verified.");
                setIsVerifying(false);
            }
        } catch (error) {
            console.error("Payment verification request failed:", error.message);
            setErrorMessage(error.response?.data?.message || "Could not verify payment. If you were charged, retry verification.");
            setIsVerifying(false);
        }
    }, [cancelled, navigate, orderId, sessionId, token, url]);

    useEffect(()=>{
        verifyPayment();
    }, [verifyPayment]);

  return (
    <div className='verify'>
        {isVerifying
            ? <div className="spinner" aria-label="Verifying payment" />
            : <div className="verify-message" role="status">
                <p>{errorMessage}</p>
                <button type="button" onClick={verifyPayment}>Retry verification</button>
              </div>}
    </div>
  )
}

export default Verify
