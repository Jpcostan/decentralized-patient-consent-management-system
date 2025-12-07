// src/hooks/useConsentContract.js
import { useCallback, useEffect, useState } from 'react';
import { BrowserProvider, Contract } from 'ethers';
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../contractConfig';

export function useConsentContract() {
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [contract, setContract] = useState(null);
  const [account, setAccount] = useState(null);
  const [isCorrectNetwork, setIsCorrectNetwork] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const connect = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);

      if (!window.ethereum) {
        throw new Error('MetaMask (window.ethereum) not found');
      }

      const browserProvider = new BrowserProvider(window.ethereum);

      // 🔹 1) FIRST: explicitly request accounts (this should trigger the MetaMask popup)
      const accounts = await browserProvider.send('eth_requestAccounts', []);

      if (!accounts || accounts.length === 0) {
        throw new Error(
          'No accounts returned from MetaMask. Please create or import an account and try again.'
        );
      }

      // 🔹 2) THEN: check network
      const network = await browserProvider.getNetwork();

      // Hardhat Local network = chainId 1337 (BigInt in ethers v6)
      if (network.chainId !== 1337n) {
        setIsCorrectNetwork(false);
        throw new Error(
          `Wrong network. Expected chainId 1337 (Hardhat Local), got ${network.chainId.toString()}`
        );
      } else {
        setIsCorrectNetwork(true);
      }

      // 🔹 3) Get signer and contract
      const signer = await browserProvider.getSigner();

      const contractInstance = new Contract(
        CONTRACT_ADDRESS,
        CONTRACT_ABI,
        signer
      );

      setProvider(browserProvider);
      setSigner(signer);
      setContract(contractInstance);
      setAccount(accounts[0]);
    } catch (err) {
      console.error('useConsentContract connect error:', err);

      let message = 'Failed to connect wallet';

      // MetaMask "user rejected" / no account case (what you saw)
      if (err.code === 4001 || err?.info?.error?.code === 4001) {
        message =
          'MetaMask request was rejected or there are no accounts configured. Please unlock MetaMask, ensure at least one account exists, and accept the connection request.';
      } else if (err.message) {
        message = err.message;
      }

      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Optional: auto-connect if user already authorized MetaMask before
  useEffect(() => {
    (async () => {
      if (!window.ethereum) return;
      try {
        const browserProvider = new BrowserProvider(window.ethereum);
        const accounts = await browserProvider.send('eth_accounts', []);
        if (accounts && accounts.length > 0) {
          await connect();
        }
      } catch {
        // ignore silent auto-connect errors
      }
    })();
  }, [connect]);

  return {
    provider,
    signer,
    contract,
    account,
    isCorrectNetwork,
    loading,
    error,
    connect,
  };
}
