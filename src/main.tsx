import React from 'react';
import {createRoot} from 'react-dom/client';
import {createBrowserRouter,RouterProvider} from 'react-router-dom';
import App,{SiteProviders} from './App';
import './styles.css'
import './mobile.css';
const router=createBrowserRouter([{path:'*',element:<SiteProviders><App/></SiteProviders>}]);
createRoot(document.getElementById('root')!).render(<React.StrictMode><RouterProvider router={router}/></React.StrictMode>);
