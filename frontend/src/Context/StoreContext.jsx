import axios from "axios";
import { createContext, useEffect } from "react";

import { useState } from "react";

export const StoreContext = createContext(null)

const getRoleFromToken = (token) => {
    try {
        const encodedPayload = token.split(".")[1]
            .replace(/-/g, "+")
            .replace(/_/g, "/");
        const paddedPayload = encodedPayload.padEnd(
            encodedPayload.length + ((4 - (encodedPayload.length % 4)) % 4),
            "="
        );
        return JSON.parse(atob(paddedPayload)).role || "";
    } catch {
        return "";
    }
};

const StoreContextProvider = (props) => {

    const [cartItem, setCartItem] = useState({});

    const url = "http://localhost:4000"
    const [token,setToken] = useState(() => localStorage.getItem("token") || "")
    const [userRole,setUserRole] = useState(() => {
        const storedRole = localStorage.getItem("userRole");
        return storedRole || getRoleFromToken(localStorage.getItem("token") || "");
    })
    const [food_list,setFoodList] = useState([])

    const addToCart = async (itemId) => {
        if (token && userRole !== "user") {
            return;
        }
        if (!cartItem[itemId]) {
            setCartItem((prev) => ({ ...prev, [itemId]: 1 }))
        }
        else {
            setCartItem((prev) => ({ ...prev, [itemId]: prev[itemId] + 1 }))
        }
        if (token) {
            await axios.post(url+"/api/cart/add",{itemId},{headers:{token}})
        }
    }
    const removeFromCart = async (itemId) => {
        if (token && userRole !== "user") {
            return;
        }
        setCartItem((prev) => ({ ...prev, [itemId]: prev[itemId] - 1 }))
        if (token) {
            await axios.post(url+"/api/cart/remove",{itemId},{headers:{token}})
        }
    }

    const getCartTotal = () => {
        let total = 0;
        for (const item in cartItem) {
            if (cartItem[item] > 0) {
                let itemInfo = food_list.find((product) => product._id === item);
                total += itemInfo.price * cartItem[item];
            }
        }
        return total;
    }

    const fetchFoodList = async () => {
        const response = await axios.get(url+"/api/food/list")
        setFoodList(response.data.data)
    }

    const loadCartData = async (token) => {
        const response = await axios.post(url+"/api/cart/get",{},{headers:{token}});
        setCartItem(response.data.cartData);
    }

    useEffect(() => {
        fetchFoodList();
    }, []);

    useEffect(() => {
        if (token && userRole === "user") {
            loadCartData(token);
        }
    }, [token, userRole]);

    const contextValue = {
        food_list,
        cartItem,
        setCartItem,
        addToCart,
        removeFromCart,
        getCartTotal,
        url,
        token,
        setToken,
        userRole,
        setUserRole
    }
    return (
        <StoreContext.Provider value={contextValue}>
            {props.children}
        </StoreContext.Provider>


    )
}
export default StoreContextProvider;