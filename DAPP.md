# UniBank Web3 Dapp

Full-featured Web3 application for interacting with the UniBank smart contract.

## 🚀 Quick Start

```bash
# Install dependencies
cd frontend
npm install

# Start development server
npm run dev

# Build for production
npm run build
```

## ✨ Features

### Core Functionality
- **MetaMask Integration**: Seamless wallet connection with automatic network detection
- **Multi-Role Support**: Distinct interfaces for Owner, Admin, and Authorized Users
- **Real-Time Updates**: Live balance tracking and deposit monitoring
- **Transaction Management**: Clear feedback for pending, success, and error states
- **Network Agnostic**: Works with any EVM-compatible network

### User Features
- View bank overview (status, interest rates, early withdrawal fee, lock period, reserves)
- Make deposits with configurable amounts
- Track all personal deposits with snapshotted rate/fee and status indicators
- Preview current interest, early withdrawal fee, and net payout per deposit
- Withdraw early before maturity (no interest, fee withheld) or withdraw matured deposits (principal + interest, no fee)
- Real-time interest and countdown display

### Admin Features (Owner/Admin)
- Toggle bank active/inactive status
- Set interest rates (in basis points)
- Set the early withdrawal fee (0–10,000 BP)
- Authorize users
- View system-wide statistics

### Owner-Only Features
- Add reserves to cover interest payments
- Grant/revoke admin privileges
- Full system control

## 🎨 UI/UX Highlights

- **Modern Design**: Glassmorphism effects with gradient backgrounds
- **Responsive Layout**: Works on desktop, tablet, and mobile
- **Toast Notifications**: Real-time feedback for all actions
- **Form Validation**: Inline validation with helpful error messages
- **Role-Based Views**: UI adapts based on user permissions
- **Status Indicators**: Clear visual feedback for deposit maturity
- **Transaction States**: Loading, pending, success, and error states

## 📋 Usage Guide

### 1. Connect Your Wallet
Click "Connect Wallet" in the top right corner to connect MetaMask.

### 2. Set Contract Address
1. Deploy UniBank contract or get address from admin
2. Paste address in the "Contract Address" field
3. Click "Set Contract"
4. Address is saved in browser localStorage

### 3. Interact Based on Role

#### **Unauthorized User (NONE)**
- Can view overview tab
- Must request admin to authorize address

#### **Authorized User (USER)**
- Make deposits (if bank is active)
- View deposit history with snapshotted rate and early fee
- Withdraw early before maturity (fee withheld, no interest) or withdraw matured deposits (principal + interest, no fee)
- Track interest accrual and net payout preview

#### **Administrator (ADMIN)**
- All user capabilities
- Toggle bank active/inactive
- Set interest rates
- Set the early withdrawal fee (0–10,000 BP)
- Authorize new users

#### **Owner (OWNER)**
- All admin capabilities
- Add reserves for interest payments
- Grant/revoke admin privileges

## 🔧 Technical Details

### Contract Integration
The dapp uses Ethers.js v6 to interact with the UniBank smart contract:
- Read-only calls for viewing data
- Signed transactions for state changes
- Event listening for real-time updates

### State Management
- React hooks for local state
- localStorage for persistent preferences
- Automatic refresh on wallet/network changes

### Error Handling
Comprehensive error parsing for common scenarios:
- User rejection (ACTION_REJECTED)
- Insufficient funds
- Contract reverts with reasons
- Network errors

### Network Support
Built-in support for popular networks:
- Ethereum Mainnet & Sepolia
- Hardhat Local (chainId 31337)
- Polygon, Optimism, Arbitrum, Base

Block explorer links auto-generate when available.

## 🎯 Key Concepts

### Interest Rate System
- Rates specified in **basis points** (100 BP = 1%)
- Each deposit captures a snapshot of the current rate
- Changing the rate only affects NEW deposits
- Example: 100 BP = 1% per minute

### Early Withdrawal Fee
- Owner or admin sets the fee in basis points (0–10,000 BP; 100 BP = 1%, 10,000 BP = 100%)
- Each deposit captures a snapshot of the current fee, just like the interest rate
- Changing the fee only affects NEW deposits
- Before maturity: no interest, fee = principal × feeBP / 10,000 is withheld and added to reserves
- From maturity onward: principal + interest, no fee

### Deposit Lock Period
- All deposits have a **5-minute (300-second) maturity period**
- Early withdrawals are allowed before maturity, with no interest and the early withdrawal fee deducted
- From the 300th second inclusive the deposit is mature and pays principal + interest without a fee
- Lock period is set by contract constant (`DEPOSIT_LOCK_MINUTES`)

### Reserve Management
- Owner must add reserves to cover interest payments
- Reserves tracked separately from user deposits
- Mature withdrawals fail if reserves are insufficient to cover the interest
- Early withdrawal fees are added to the reserves

### Role Hierarchy
```
OWNER (Deployer)
  ├─ Full control
  └─ Can grant ADMIN
     ├─ ADMIN
     │  ├─ Manage users
     │  └─ Set rates
     └─ AUTHORIZED USER
        ├─ Deposit
        └─ Withdraw
```

## 🐛 Troubleshooting

### MetaMask Issues
- **"MetaMask not detected"**: Install the browser extension
- **"MetaMask locked"**: Unlock your wallet
- **Network mismatch**: Switch to correct network in MetaMask

### Transaction Failures
- **"User is not authorized"**: Ask admin to whitelist your address
- **"Bank is not active"**: Owner must activate the bank; deposits and withdrawals (including early) are blocked
- **"Fee must be between 0 and 10000 BP."**: Enter an early withdrawal fee from 0 to 10,000 BP
- **"Deposit already withdrawn."**: Each deposit can be withdrawn only once
- **"Insufficient reserves to cover interest"**: Owner needs to add more reserves (only mature withdrawals can fail this way)
- **"I received less than I deposited"**: The deposit was withdrawn early; check the early withdrawn fee and the `EarlyWithdrawalFeeCharged` event
- **"Insufficient funds"**: Not enough ETH in wallet

### Contract Address Issues
- Ensure address starts with `0x`
- Verify contract is deployed on current network
- Check for typos in address

## 📁 Project Structure

```
uni-bank/
├── contracts/           # Solidity contracts
│   └── UniBank.sol
├── test/                # Hardhat tests
├── artifacts/           # Compiled contracts (contains ABI)
├── frontend/            # React dapp
│   ├── src/
│   │   ├── abi/         # Contract ABI
│   │   ├── utils/       # Helper functions
│   │   ├── contexts/    # React contexts
│   │   └── App.tsx      # Main app component
│   ├── public/
│   └── package.json
├── hardhat.config.js
└── README.md
```

## 🔄 Development Workflow

### Configure MetaMask
#### Add a custom network:
```bash
Network name: Hardhat Local
RPC URL: http://127.0.0.1:8545
Chain ID: 1337
Currency symbol: ETH
```

### After Contract Changes
```bash
# Recompile contract
npx hardhat compile

# Copy new ABI to frontend
cp artifacts/contracts/UniBank.sol/UniBank.json frontend/src/abi/

# Rebuild frontend
cd frontend
npm run build
```

### Testing Locally
```bash
# Terminal 1: Start Hardhat node
npx hardhat node

# Terminal 2: Deploy contract
npx hardhat run scripts/deploy.js --network localhost

# Terminal 3: Start frontend
cd frontend
npm run dev

# Connect MetaMask to localhost:8545
# Use contract address from deployment
```

## 🎨 Customization

### Styling
- Tailwind classes in `App.tsx` and `index.css`
- Color scheme defined in `tailwind.config.js`
- Gradient background via CSS custom properties

### Features
- Add new tabs by extending the `tab` state
- Add new admin functions by following existing patterns
- Extend error handling in `utils/errors.ts`

## 📦 Dependencies

### Core
- **React 18**: UI framework
- **TypeScript**: Type safety
- **Vite**: Build tool
- **Ethers.js v6**: Blockchain interactions

### UI/UX
- **Tailwind CSS**: Utility-first styling
- **React Hot Toast**: Toast notifications
- **Headless UI**: Accessible components
- **Heroicons**: Icon library
- **date-fns**: Date formatting

## 📝 License

MIT

## 🤝 Contributing

This is an educational project. Feel free to fork and modify!

---

**Built with ❤️ for learning Web3 development**
