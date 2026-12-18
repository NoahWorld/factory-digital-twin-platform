import { createContext, useContext } from "react";

// This is an additional restriction. Project and module checks still apply.
export const DeletionPermission = createContext(true);
export const useCanDelete = () => useContext(DeletionPermission);
