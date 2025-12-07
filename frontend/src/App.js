// src/App.js
import React, { useState, useEffect } from 'react';
import './App.css';
import Web3Connection from './components/Web3Connection';
import ConsentManager from './components/ConsentManager';
import PatientDataViewer from './components/PatientDataViewer';
import { useConsentContract } from './hooks/useConsentContract';
import OnChainConsentPanels from './components/OnChainConsentPanels';
import AnalyticsCard from './components/AnalyticsCard';


const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001';

function App() {
  // Backend data state (unchanged idea, just renamed for clarity)
  const [patients, setPatients] = useState([]);
  const [providers, setProviders] = useState([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState(null);

  // Web3 / contract state comes from our custom hook
  const {
    provider,
    signer,
    contract,
    account,
    isCorrectNetwork,
    loading: web3Loading,
    error: web3Error,
    connect,
  } = useConsentContract();

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setDataLoading(true);
      setDataError(null);

      const [patientsRes, providersRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/patients`),
        fetch(`${API_BASE_URL}/api/providers`),
      ]);

      const patientsData = await patientsRes.json();
      const providersData = await providersRes.json();

      if (patientsData.success) {
        setPatients(patientsData.data);
      }
      if (providersData.success) {
        setProviders(providersData.data);
      }
    } catch (err) {
      console.error('Error fetching data:', err);
      setDataError('Failed to load data from backend');
    } finally {
      setDataLoading(false);
    }
  };

  return (
    <div className="App">
      <header className="App-header">
        <h1>🏥 Healthcare Blockchain Assessment</h1>
        <p>Patient Consent Management System</p>
      </header>

      <div className="container">
        {/* Wallet / network connection UI */}
        <Web3Connection
          account={account}
          isCorrectNetwork={isCorrectNetwork}
          loading={web3Loading}
          error={web3Error}
          connect={connect}
        />

        {/* Show any backend data error */}
        {dataError && (
          <div className="error-message">
            ⚠️ {dataError}
          </div>
        )}

        {dataLoading ? (
          <div className="loading">Loading data...</div>
          ) : (
                <>
                <ConsentManager
                  account={account}
                  contract={contract}
                  patients={patients}
                  providers={providers}
                />
                <PatientDataViewer
                  patients={patients}
                  providers={providers}
                />
                {/* New on-chain history + access requests panels */}
              <OnChainConsentPanels account={account} />

               {/* New analytics summary card */}
              <AnalyticsCard account={account} />
              </>
)}

      </div>
    </div>
  );
}

export default App;
