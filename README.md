# ResolveOps 2.0
### Intelligent IT Incident and Service Management Platform

ResolveOps is a full-stack MERN application designed to streamline enterprise IT incident reporting, intelligent prioritization, engineer assignment, SLA monitoring and incident resolution through a centralized platform.

## Key Features

- Secure JWT authentication and role-based access control.
- Complete incident management lifecycle.
- Intelligent incident classification and priority recommendations.
- TF-IDF and cosine similarity-based duplicate incident detection.
- Engineer assignment recommendations based on specialization and workload.
- SLA monitoring and explainable risk scoring.
- Interactive command center with database-backed analytics.
- Kanban board for incident status management.
- Knowledge base with article review and publishing.
- Persistent notifications and incident activity history.
- Filterable reports and CSV exports.
- Responsive interface with independent sidebar scrolling.

## User Roles

| Role | Responsibilities |
|---|---|
| Admin | Manage incidents, assign engineers, monitor workloads, publish knowledge articles and access reports. |
| IT Support Engineer | Manage assigned incidents, investigate issues, update status and document resolutions. |
| Reporter | Report IT issues, track personal incidents and communicate with support teams. |

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, CSS |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas, Mongoose |
| Authentication | JWT, bcryptjs |
| Visualization | Recharts |
| API Communication | Axios, REST APIs |
| Icons | Lucide React |
| Development Tools | VS Code, CodeZero, Git, GitHub |

## System Architecture

```mermaid
flowchart TD
    A[Admin] --> D[React Frontend]
    B[IT Support Engineer] --> D
    C[Reporter] --> D
    D --> E[Express REST API]
    E --> F[Authentication and RBAC]
    F --> G[Incident Management]
    F --> H[Intelligence Engine]
    F --> I[SLA and Analytics]
    F --> J[Knowledge Base and Notifications]
    G --> K[(MongoDB Atlas)]
    H --> K
    I --> K
    J --> K
```

## Incident Workflow

```mermaid
flowchart LR
    A[Reporter creates incident] --> B[Intelligent classification]
    B --> C[Admin reviews incident]
    C --> D[Engineer assignment]
    D --> E[In Progress]
    E --> F[Resolved]
    F --> G[Reporter tracks resolution]
```

## Project Structure

```
ResolveOps/
├── client/          React frontend
├── server/          Express backend
├── .gitignore
└── README.md
```

## Installation and Setup

### Prerequisites

- Node.js and npm
- Git
- MongoDB Atlas account or compatible MongoDB instance

### Clone the repository

```bash
git clone https://github.com/Chianthchiru/ResolveOps.git
cd ResolveOps
```

### Install dependencies

```bash
npm --prefix server ci
npm --prefix client ci
```

### Environment Configuration

Create a server/.env file using server/.env.example as a reference.

```env
PORT=5000
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_secure_random_secret
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
```

Configure MongoDB network access for the development environment. Never commit actual credentials.

### Start the backend

```bash
npm --prefix server run dev
```

### Start the frontend

In a separate terminal:

```bash
npm --prefix client run dev
```

Frontend: http://localhost:5173

Backend: http://localhost:5000

Health endpoint: http://localhost:5000/api/health

## API Modules

| Endpoint | Purpose |
|---|---|
| /api/auth | Authentication |
| /api/incidents | Incident management |
| /api/dashboard | Dashboard analytics |
| /api/intelligence | Incident intelligence |
| /api/admin | Administrative operations |
| /api/sla | SLA monitoring |
| /api/knowledge | Knowledge management |
| /api/notifications | User notifications |
| /api/reports | Reporting and exports |

## Testing

```bash
npm --prefix server test
npm --prefix client run lint
npm --prefix client run build
```

Manual end-to-end verification includes Reporter incident creation, Admin assignment, Engineer resolution and Reporter status verification.

Newly registered users receive Reporter access. Elevated roles must be provisioned by a trusted database administrator.

## Security

- Password hashing using bcryptjs.
- JWT-based authentication.
- Server-side role-based authorization.
- Authentication rate limiting.
- Input validation and security middleware.
- Environment-based credential management.

## CodeZero Development Workflow

CodeZero was used during five development phases:

1. Backend foundation and project architecture.
2. MongoDB integration and authentication.
3. Incident management and dashboard APIs.
4. React frontend and role-based interface.
5. Advanced intelligence, SLA monitoring, knowledge base and reporting.

Generated implementations were reviewed and tested during development. The final CodeZero task-status update was limited by the daily tool-call quota.

## Current Limitations

- Incident intelligence uses explainable rule-based and text-similarity techniques rather than a trained large language model.
- Historical trends depend on actual incident records.
- Notifications use polling.
- The application is configured for local development and demonstration.

## Future Enhancements

- Email and Microsoft Teams integration.
- Real-time WebSocket notifications.
- Enterprise single sign-on.
- Advanced predictive incident analytics.
- Cloud deployment and automated CI/CD.

## Developer

**Chiranth D E**

Master of Computer Applications (MCA)

RV Institute of Technology and Management, Bengaluru

Developed for the Frigga Cloud Software Developer Internship Assessment.

[GitHub](https://github.com/Chianthchiru) | [LinkedIn](https://www.linkedin.com/in/chiranthde)
