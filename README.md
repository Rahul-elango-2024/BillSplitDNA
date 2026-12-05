# 💰 BillSplitDNA
### Smart Group Expense Management & Settlement Platform

**Record together. Split automatically. Settle transparently.**

BillSplitDNA is a full-stack group expense management platform designed to simplify the way people manage shared expenses. Whether you're travelling with friends, sharing accommodation, organizing events, or managing household expenses, BillSplitDNA helps you track spending, calculate individual contributions, and settle debts efficiently.

The platform provides intelligent expense splitting, receipt scanning using OCR, real-time balance calculations, optimized debt settlement suggestions, and transaction history — all through a centralized interface.

---

## 📌 Table of Contents

- [About the Project](#-about-the-project)
- [Problem Statement](#-problem-statement)
- [Our Solution](#-our-solution)
- [Key Features](#-key-features)
- [Expense Splitting Methods](#-expense-splitting-methods)
- [Financial Calculation Engine](#-financial-calculation-engine)
- [System Architecture](#-system-architecture)
- [Technology Stack](#-technology-stack)
- [Project Structure](#-project-structure)
- [Prerequisites](#-prerequisites)
- [Installation and Setup](#-installation-and-setup)
- [Running the Application](#-running-the-application)
- [Demo Account](#-demo-account)
- [API Documentation](#-api-documentation)
- [Testing](#-testing)
- [Database Design](#-database-design)
- [Security](#-security)
- [Team Members](#-team-members)
- [Contributing](#-contributing)
- [Future Enhancements](#-future-enhancements)

---

## 🚀 About the Project

Managing expenses among a group of people can become complicated when multiple members pay for different things and expenses need to be divided fairly.

Traditional expense tracking often involves manual calculations, spreadsheets, and repeated discussions about who owes whom.

**BillSplitDNA solves this problem by automating expense calculations and simplifying repayments.**

Users can create groups, add members, record shared expenses, select different splitting methods, scan receipts, monitor balances, and view optimized repayment suggestions.

The application is built using a modern full-stack architecture with React, FastAPI, and PostgreSQL.

---

## ❗ Problem Statement

Managing shared expenses manually creates several challenges:

- Difficulty tracking who paid for each expense.
- Confusion when expenses are shared unequally.
- Errors during manual calculations.
- Difficulty identifying who owes money to whom.
- Complicated repayment tracking.
- Time-consuming expense entry from physical receipts.
- Lack of transparency in group spending.

These problems become more difficult as the number of members and transactions increases.

## 💡 Our Solution

BillSplitDNA provides a centralized platform that automates group expense management.

The application allows users to:

1. Create groups and invite or add members.
2. Record expenses and assign participants.
3. Split expenses using multiple calculation methods.
4. Scan receipts and extract transaction information using OCR.
5. Automatically calculate individual balances.
6. Generate optimized debt settlement suggestions.
7. Record completed repayments.
8. Maintain a complete transaction and activity history.

---

## ✨ Key Features

### 1. User Authentication and Authorization

- User registration and login.
- Secure password hashing using bcrypt.
- JWT-based authentication.
- Protected application routes.
- User profile management.
- Server-side authorization and group membership validation.

### 2. Group Management

- Create and manage expense groups.
- Add and remove group members.
- Assign group administrator roles.
- View group details and member information.
- Maintain separate expense records for each group.

### 3. Smart Expense Management

- Create and manage group expenses.
- Select the person who paid.
- Add expense descriptions, categories, dates, and notes.
- Select participants involved in an expense.
- Edit and delete expenses based on authorization.
- Maintain expense audit records.

### 4. Multiple Expense Splitting Methods

BillSplitDNA supports four different expense splitting methods:

| Method | Description |
|---|---|
| Equal Split | Divides the expense equally among selected members. |
| Exact Amount | Allows users to specify the exact amount each member owes. |
| Percentage Split | Divides the expense using custom percentages. |
| Share-Based Split | Divides expenses according to predefined share values. |

### 5. Receipt Scanning and OCR

The receipt scanning module uses Tesseract OCR to extract information from uploaded receipt images.

Features include:

- Receipt image upload.
- Merchant name extraction.
- Transaction date extraction.
- Total amount detection.
- Line-item extraction.
- OCR confidence information.
- Manual correction of extracted information.
- Receipt viewing and downloading.
- Duplicate receipt detection.
- Explicit user confirmation before creating an expense.

**Important:** Receipt scanning does not automatically create expenses. Users must review and confirm the extracted information.

### 6. Automated Balance Calculation

The balance engine calculates the net financial position of every group member.

- Identifies members who need to pay.
- Identifies members who should receive money.
- Includes completed repayments.
- Excludes pending or cancelled repayments from completed settlement calculations.
- Maintains balanced group financial records.

### 7. Smart Debt Settlement

BillSplitDNA simplifies repayments by generating optimized settlement suggestions.

Features include:

- Automatic debt simplification.
- Reduced number of repayment transactions.
- Clear payer and receiver information.
- Suggested repayment amounts.
- Manual repayment recording.
- Settlement completion and cancellation.
- Settlement history tracking.

The MVP records repayments manually and does not process actual UPI or bank payments.

### 8. Dashboard and Analytics

The dashboard provides an overview of group financial activity.

It includes:

- Active groups.
- Total group spending.
- Amount owed to the user.
- Amount the user owes.
- Group-wise net positions.
- Category-wise spending visualization.
- Recent expenses.
- Recent activity.
- Quick navigation to important features.

Dashboard information is retrieved from the backend and PostgreSQL database.

### 9. Transaction History

- View expense and settlement activities.
- Group-specific transaction history.
- Filter transaction records.
- Paginated history retrieval.
- Maintain audit information for important operations.

---

## 🧮 Expense Splitting Methods

BillSplitDNA supports four flexible splitting methods.

### Equal Split

The total expense is divided equally among all selected members.

**Example:**

Total expense = ₹1,000

Members = 4

Each member's share = ₹250

### Exact Amount Split

Members can specify the exact amount they are responsible for.

**Example:**

| Member | Share |
|---|---:|
| Rahul | ₹400 |
| Arjun | ₹300 |
| Karthik | ₹200 |
| Vijay | ₹100 |
| **Total** | **₹1,000** |

### Percentage Split

Members can be assigned custom percentage values.

**Example:**

| Member | Percentage | Share |
|---|---:|---:|
| Rahul | 40% | ₹400 |
| Arjun | 30% | ₹300 |
| Karthik | 20% | ₹200 |
| Vijay | 10% | ₹100 |
| **Total** | **100%** | **₹1,000** |

### Share-Based Split

Expenses are divided based on predefined share values.

**Example:**

Total expense = ₹1,000

Shares = 4 : 3 : 2 : 1

| Member | Shares | Amount |
|---|---:|---:|
| Rahul | 4 | ₹400 |
| Arjun | 3 | ₹300 |
| Karthik | 2 | ₹200 |
| Vijay | 1 | ₹100 |
| **Total** | **10** | **₹1,000** |

---

## 💹 Financial Calculation Engine

One of the core components of BillSplitDNA is its financial calculation and balance engine.

### Net Balance Calculation

The application uses the following formula:

**Net Balance = (Total Paid − Total Share) + Completed Repayments Sent − Completed Repayments Received**

Interpretation:

- Positive balance: The member should receive money.
- Negative balance: The member needs to pay money.
- Zero balance: The member has settled their expenses.

### Example Scenario

Consider a group with five members:

- Pawan
- Rahul
- Arjun
- Karthik
- Vijay

Pawan pays ₹5,000 and Rahul pays ₹2,500.

Total group spending = ₹7,500.

Each member's equal share = ₹1,500.

| Member | Total Paid | Total Share | Net Balance |
|---|---:|---:|---:|
| Pawan | ₹5,000 | ₹1,500 | +₹3,500 |
| Rahul | ₹2,500 | ₹1,500 | +₹1,000 |
| Arjun | ₹0 | ₹1,500 | -₹1,500 |
| Karthik | ₹0 | ₹1,500 | -₹1,500 |
| Vijay | ₹0 | ₹1,500 | -₹1,500 |

The settlement engine generates repayment suggestions to clear these balances.

### Financial Precision

To avoid floating-point calculation errors:

- Backend calculations use Python `Decimal`.
- PostgreSQL stores monetary values using `NUMERIC(12, 2)`.
- Percentages use `NUMERIC(7, 4)`.
- Share values use `NUMERIC(10, 4)`.
- Frontend previews use `BigInt` fixed-point arithmetic.
- Splits are reconciled to the exact paise.

The balance engine maintains the invariant:

`SUM(net_balance) == 0.00`

---

## 🏗️ System Architecture

BillSplitDNA follows a frontend-backend-database architecture.

```mermaid
flowchart TD
    A[User] --> B[React Frontend]
    B --> C[FastAPI Backend]
    C --> D[JWT Authentication]
    C --> E[API Routers]
    E --> F[Business Logic Services]
    F --> G[SQLAlchemy ORM]
    G --> H[(PostgreSQL Database)]
    F --> I[Tesseract OCR]
    F --> J[Balance and Settlement Engine]
    F --> K[Audit and History Services]
```

### Architecture Components

**Frontend Layer**
- React
- Vite
- Tailwind CSS
- API integration
- Authentication context
- Dashboard and interactive components

**Backend Layer**
- FastAPI REST APIs
- JWT authentication
- Request validation
- Business logic services
- Expense calculation engine
- OCR processing
- Settlement optimization

**Database Layer**
- PostgreSQL
- SQLAlchemy ORM
- Alembic migrations
- Relational data management
- Transaction and audit records

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React, JavaScript, Vite |
| Styling | Tailwind CSS |
| Backend | Python, FastAPI |
| ORM | SQLAlchemy |
| Database | PostgreSQL 17 |
| Migrations | Alembic |
| Authentication | JWT, bcrypt |
| OCR | Tesseract OCR, Pytesseract |
| Image Processing | Pillow |
| API Documentation | Swagger UI / OpenAPI |
| Testing | Pytest |
| Version Control | Git and GitHub |

---

## 📁 Project Structure

```text
BillSplitDNA/
│
├── backend/
│   ├── alembic/
│   │   └── versions/
│   │
│   ├── app/
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   ├── database.py
│   │   │   └── security.py
│   │   │
│   │   ├── models/
│   │   ├── routers/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── main.py
│   │
│   ├── tests/
│   ├── uploads/
│   ├── requirements.txt
│   └── .env.example
│
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── context/
│   │   ├── pages/
│   │   ├── utils/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── index.css
│   │
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js
│
├── start-backend.ps1
├── start-frontend.ps1
├── README.md
└── .gitignore
```

---

## 💻 Prerequisites

Install the following software before setting up the project.

| Software | Required Version |
|---|---|
| Python | 3.11 or higher |
| Node.js | 20 or higher |
| npm | Compatible with Node.js |
| PostgreSQL | 17 |
| Tesseract OCR | 5.x |
| Git | Latest stable version |

### Tesseract OCR Installation

Download and install Tesseract OCR for Windows.

After installation, verify it using:

```powershell
tesseract --version
```

Ensure the English language pack (`eng`) is installed.

Default installation path used in this project:

```text
C:\Program Files\Tesseract-OCR\tesseract.exe
```

---

## ⚙️ Installation and Setup

Follow these steps to run BillSplitDNA locally.

### 1. Clone the Repository

```bash
git clone https://github.com/Rahul-elango-2024/BillSplitDNA.git
```

Navigate into the project:

```bash
cd BillSplitDNA
```

### 2. Configure PostgreSQL

Start PostgreSQL and create the project database.

Open PostgreSQL or use `psql`:

```sql
CREATE DATABASE billsplitdna;
```

Ensure PostgreSQL is running on:

```text
127.0.0.1:5432
```

### 3. Backend Environment Setup

Navigate to the backend directory:

```powershell
cd backend
```

Create a Python virtual environment:

```powershell
python -m venv .venv
```

Activate it:

```powershell
.\.venv\Scripts\Activate.ps1
```

Install dependencies:

```powershell
python -m pip install -r requirements.txt
```

Create a `.env` file inside the backend directory.

Use the following configuration as a template:

```env
APP_NAME=BillSplitDNA
APP_ENV=development

DATABASE_URL=postgresql+psycopg://postgres:<YOUR_PASSWORD>@localhost:5432/billsplitdna

SECRET_KEY=<YOUR_LONG_RANDOM_SECRET_KEY>

ACCESS_TOKEN_EXPIRE_MINUTES=1440

CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174

TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe

UPLOAD_DIR=uploads
```

Replace the database password and secret key with your own values.

**Never upload your actual `.env` file to GitHub.**

### 4. Run Database Migrations

From the backend directory:

```powershell
.\.venv\Scripts\alembic.exe upgrade head
```

This creates and updates the required database tables.

### 5. Frontend Environment Setup

Open another terminal and navigate to the frontend directory:

```powershell
cd frontend
```

Install dependencies:

```powershell
npm install
```

Create a `.env` file inside the frontend directory:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

---

## ▶️ Running the Application

BillSplitDNA requires two separate development servers.

### Option 1: Using Startup Scripts

Open PowerShell in the project root directory.

**Terminal 1 – Backend**

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\start-backend.ps1
```

Backend starts at:

`http://127.0.0.1:8000`

**Terminal 2 – Frontend**

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\start-frontend.ps1
```

Frontend starts at:

`http://127.0.0.1:5173`

### Option 2: Manual Startup

**Start Backend**

```powershell
cd backend

.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

**Start Frontend**

```powershell
cd frontend

npm run dev -- --host 127.0.0.1 --port 5173
```

### Application URLs

| Service | URL |
|---|---|
| Frontend Application | http://127.0.0.1:5173 |
| Backend API | http://127.0.0.1:8000 |
| Swagger Documentation | http://127.0.0.1:8000/docs |
| API Health Check | http://127.0.0.1:8000/api/health |

---

## 🎮 Demo Account

BillSplitDNA includes a predefined demo account for development and college demonstrations.

| Field | Value |
|---|---|
| Email | `demo@billsplitdna.com` |
| Password | `BillSplit@123` |
| Access | Development and demo only |

On the login page, select:

**Login as Demo User**

The frontend authenticates through the regular login API and receives a JWT.

### Demo Data

The demo seeder creates:

- A predefined demo user.
- A group named **BillSplitDNA Demo Group**.
- Four group members.
- Four sample expenses.
- Examples covering all four splitting methods.
- A sample settlement.

### Seed Demo Data

The backend startup script runs the demo seeder automatically.

To seed manually:

```powershell
cd backend

.\.venv\Scripts\python.exe -m app.services.demo_seed
```

### Reset Demo Data

To reset and recreate demo data:

```powershell
.\.venv\Scripts\python.exe -m app.services.demo_seed --reset
```

The reset operation is designed to remove only the demo user and demo group data while preserving other users and groups.

**Security Warning:** These credentials are public and must only be used for local development or demonstrations. Disable the demo account and remove the demo login button before deploying the application publicly.

---

## 📡 API Documentation

BillSplitDNA uses REST APIs built with FastAPI.

The API documentation is automatically generated using OpenAPI.

After starting the backend, visit:

`http://127.0.0.1:8000/docs`

### Main API Modules

| Module | Purpose |
|---|---|
| Authentication | Registration, login and current user |
| Groups | Group creation and member management |
| Expenses | Expense creation and management |
| Splitting | Expense split calculations |
| Balances | Member balance calculations |
| Settlements | Debt repayment and settlement management |
| Receipts | Receipt upload, OCR and confirmation |
| Dashboard | Financial overview and analytics |
| History | Transaction and activity history |
| Health | Backend and database health checks |

### Important API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register a user |
| POST | `/api/auth/login` | Authenticate a user |
| GET | `/api/auth/me` | Retrieve current user |
| GET | `/api/health` | Check backend health |
| GET | `/api/dashboard` | Retrieve dashboard information |
| GET | `/api/groups` | List user groups |
| GET | `/api/groups/{group_id}/balances` | Retrieve group balances |
| POST | `/api/groups/{group_id}/expenses/{expense_id}/split` | Create expense splits |
| GET | `/api/groups/{group_id}/debts` | Retrieve optimized debt suggestions |
| GET | `/api/history` | Retrieve transaction history |

For the complete request and response schemas, refer to Swagger UI.

---

## 🧪 Testing

The project includes automated backend tests and frontend production build verification.

### Backend Tests

The backend test suite uses Pytest and an isolated test database named `billsplitdna_test`.

Run:

```powershell
cd backend

.\.venv\Scripts\pytest.exe -v
```

### Frontend Production Build

Run:

```powershell
cd frontend

npm run build
```

### Database Migration Check

Run:

```powershell
cd backend

.\.venv\Scripts\alembic.exe check
```

This checks whether model changes require additional migration operations.

### Verified Project Test Results

The completed integration test report recorded:

| Test | Result |
|---|---|
| Backend automated tests | 30 passed |
| Backend failures | 0 |
| Backend skipped tests | 0 |
| Frontend production build | Passed |
| Database migration check | Passed |
| API health check | HTTP 200 |
| Desktop browser navigation | Passed |
| Mobile layout check | Passed |
| OCR and settlement integration test | Passed |

These results describe the completed development test run. They are not a guarantee that every environment will produce identical results.

---

## 🗄️ Database Design

BillSplitDNA uses PostgreSQL for persistent storage.

The database contains the following primary tables:

| Table | Purpose |
|---|---|
| users | User account information |
| groups | Group details |
| group_members | Group membership and roles |
| expenses | Expense records |
| expense_splits | Individual expense shares |
| settlements | Repayment and settlement records |
| receipts | Uploaded receipt metadata and processing status |
| audit_logs | Important application activity records |
| alembic_version | Database migration version tracking |

### Database Management

- SQLAlchemy manages database operations.
- Alembic handles schema migrations.
- PostgreSQL transactions maintain data consistency.
- Decimal-based calculations preserve monetary accuracy.
- Database constraints and authorization checks protect important operations.

---

## 🔐 Security

Security and data integrity are important parts of BillSplitDNA.

Implemented security measures include:

- Password hashing using bcrypt.
- JWT-based authentication.
- Token validation against active database users.
- Protected frontend routes.
- Backend authorization checks.
- Group membership validation.
- Administrator permission checks.
- Input validation through Pydantic schemas.
- Receipt file type and image validation.
- Maximum receipt upload size of 10 MB.
- Image dimension restrictions.
- OCR execution timeout of 15 seconds.
- UUID-based receipt storage keys.
- Duplicate receipt detection using SHA-256.
- Audit logging for important operations.

### Important Production Considerations

The current application is designed as a development and demonstration MVP.

Before public production deployment:

- Replace the demo account with a secure demo strategy or disable it.
- Use secure HttpOnly cookies and CSRF protection instead of localStorage-based JWT storage.
- Configure production secrets through a secure secret manager.
- Enable HTTPS.
- Configure production CORS origins.
- Review database access permissions.
- Configure secure receipt storage and backups.
- Add appropriate monitoring and rate limiting.

---

## 👥 Team Members

BillSplitDNA is developed as a collaborative group project.

| Role | Team Member | GitHub Profile |
|---|---|---|
| Project Lead | Rahul Elango | [GitHub](https://github.com/Rahul-elango-2024) |
| Team Member 2 | Adithya| Add GitHub Link |
| Team Member 3 | Pawan Eswaran| Add GitHub Link |


*Update the table with the actual names and GitHub usernames of all contributors.*

---

## 🤝 Contributing

We welcome contributions from our project team and other developers.

### Getting Started

Clone the repository:

```bash
git clone https://github.com/Rahul-elango-2024/BillSplitDNA.git
```

Create a separate branch:

```bash
git checkout -b feature/your-feature-name
```

Make your changes and commit:

```bash
git add .
git commit -m "Add: your feature description"
```

Push your branch:

```bash
git push origin feature/your-feature-name
```

Open a Pull Request on GitHub for review.

### Contribution Guidelines

- Keep changes focused and well documented.
- Follow the existing project structure.
- Test backend changes before submitting.
- Ensure the frontend production build passes.
- Never commit `.env` files, passwords or API keys.
- Avoid committing generated files and private receipt uploads.
- Use meaningful commit messages.

---

## 🔮 Future Enhancements

Potential future improvements include:

- UPI payment gateway integration.
- Email and push notifications.
- Real-time group expense updates.
- Advanced spending analytics.
- Export transactions to PDF and Excel.
- Multi-currency expense support.
- Improved OCR for handwritten and low-quality receipts.
- Recurring expenses.
- Expense reminders.
- Mobile application support.
- Cloud deployment and scalable infrastructure.

These are proposed enhancements and are not necessarily implemented in the current version.

---

## 📄 License

No license has been specified yet.

If the team intends to allow public reuse, modification and distribution of this project, consider adding an appropriate open-source license such as the MIT License.

---

## ❤️ Acknowledgements

We would like to acknowledge the open-source technologies and tools that made this project possible:

- React
- Vite
- Tailwind CSS
- FastAPI
- SQLAlchemy
- PostgreSQL
- Alembic
- Tesseract OCR
- Python
- Git and GitHub

---

<p align="center">

**BillSplitDNA**

*Record together. Split automatically. Settle transparently.*

Built with ❤️ by the BillSplitDNA Team.

</p>
