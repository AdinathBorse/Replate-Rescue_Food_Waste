import React, { useEffect, useState } from 'react'
import './PlaceOrder.css'
import { useContext } from 'react'
import { StoreContext } from '../../Context/StoreContext'
import axios from 'axios'
import { useNavigate } from 'react-router-dom'
const PlaceOrder = () => {
  const { getCartTotal, token, food_list, cartItem, url } = useContext(StoreContext);
  const [data, setData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    street: "",
    city: "",
    state: "",
    zipcode: "",
    country: "",
    phone: ""
  })
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const onChangeHandler = (event) => {
    const name = event.target.name;
    const value = event.target.value;
    setData(data => ({ ...data, [name]: value }))
  }

  const placeOrder = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrorMessage("");
    try {
      const orderItem = food_list
        .filter((item) => cartItem[item._id] > 0)
        .map((item) => ({ ...item, quantity: cartItem[item._id] }));
      const orderData = {
        address: data,
        items: orderItem,
        amount: getCartTotal() + 2,
      };
      const response = await axios.post(url + "/api/order/place", orderData, { headers: { token } });
      if (!response.data.success || !response.data.session_url) {
        throw new Error(response.data.message || "Could not start checkout.");
      }
      window.location.replace(response.data.session_url);
    } catch (requestError) {
      setErrorMessage(requestError.response?.data?.message || requestError.message || "Could not start checkout.");
      setSubmitting(false);
    }
  }
  const navigate = useNavigate();

  useEffect(()=>{
    if (!token) {
      navigate('/cart')
    }
    else if (getCartTotal()===0) {
      navigate('/cart')
    }
  },[token])

  return (
    <form onSubmit={placeOrder} className='place-order'>
      <div className="place-order-left">
        <p className="title">Delivery Information</p>
        <div className="multy-fields">
          <input required name='firstName' onChange={onChangeHandler} value={data.firstName} type="text" placeholder='First name' />
          <input required name='lastName' onChange={onChangeHandler} value={data.lastName} type="text" placeholder='Last name' />
        </div>
        <input required name='email' onChange={onChangeHandler} value={data.email} type="email" placeholder='Email Address' />
        <input required name='street' onChange={onChangeHandler} value={data.street} type="text" placeholder='Street' />
        <div className="multy-fields">
          <input required name='city' onChange={onChangeHandler} value={data.city} type="text" placeholder='City' />
          <input required name='state' onChange={onChangeHandler} value={data.state} type="text" placeholder='State' />
        </div>
        <div className="multy-fields">
          <input required name='zipcode' onChange={onChangeHandler} value={data.zipcode} type="text" placeholder='Zip Code' />
          <input required name='country' onChange={onChangeHandler} value={data.country} type="text" placeholder='Country' />
        </div>
        <input required name='phone' onChange={onChangeHandler} value={data.phone} type="text" placeholder='Phone Number' />
      </div>
      <div className="place-order-right">
        <div className="cart-total">
          <h2>Cart Total</h2>
          <div>
            <div className="cart-total-details">
              <p>Subtotal</p>
              <p>₹{getCartTotal()}</p>
            </div>
            <hr />
            <div className="cart-total-details">
              <p>Delivery Fee</p>
              <p>₹{getCartTotal() === 0 ? "0" : "50"}</p>
            </div>
            <hr />
            <div className="cart-total-details">
              <b>Total</b>
              <b>₹{getCartTotal() + (getCartTotal() === 0 ? "" : 50)}</b>
            </div>

          </div>
          {errorMessage && <p className="place-order-error" role="alert">{errorMessage}</p>}
          <button type='submit' disabled={submitting}>{submitting ? "STARTING CHECKOUT..." : "PROCEED TO PAYMENT"}</button>
        </div>
      </div>

    </form>
  )
}

export default PlaceOrder
