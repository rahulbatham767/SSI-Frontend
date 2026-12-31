import { configureStore, combineReducers } from "@reduxjs/toolkit";
import authReducer from "./slices/authSlice";
import adminReducer from "./slices/adminSlice";
import issuerReducer from "./slices/issuerSlice";
import holderReducer from "./slices/holderSlice";
import verifierReducer from "./slices/verifierSlice";
import connectionsReducer from "./slices/connectionsSlice";
import notificationsReducer from "./slices/notificationsSlice";
import messagingReducer from "./slices/messagingSlice";

const appReducer = combineReducers({
  auth: authReducer,
  admin: adminReducer,
  issuer: issuerReducer,
  holder: holderReducer,
  verifier: verifierReducer,
  connections: connectionsReducer,
  notifications: notificationsReducer,
  messaging: messagingReducer,
});

// Actions that end the signed-in session. Each one resets every slice to its initial state, so
// one account's credentials, connections or messages are never shown to the next account that
// signs in in the same tab (sign-out navigates without reloading the page).
const SESSION_END_ACTIONS = new Set(["auth/logout", "auth/logoutUser/pending", "auth/logoutUser/fulfilled"]);

const rootReducer = (state, action) => {
  if (SESSION_END_ACTIONS.has(action.type)) {
    // The auth slice still runs its own handler on the fresh state (it clears browser storage)
    return appReducer(undefined, action);
  }
  if (action.type === "auth/fetchCurrentUser/rejected") {
    const status = action.payload?.status;
    if (status === 401 || status === 403) return appReducer(undefined, action);
  }
  return appReducer(state, action);
};

export const store = configureStore({
  reducer: rootReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
    }),
});

export default store;
