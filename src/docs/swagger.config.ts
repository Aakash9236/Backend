import swaggerJsdoc from 'swagger-jsdoc';
import { env } from '../config/env.config';

const swaggerDefinition = {
  openapi: '3.0.0',
  info: {
    title: 'Multi-Service On-Demand Platform API',
    version: '1.0.0',
    description:
      'Production-quality Modular Monolith Backend supporting Customer, Partner, Admin, Home Shifting, Vehicle Booking, and On-Demand Home Services.',
    contact: {
      name: 'Platform Engineering Team',
    },
  },
  servers: [
    {
      url: `http://localhost:${env.PORT}`,
      description: 'Local Development Server',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter JWT Access Token',
      },
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter JWT Access Token',
      },
    },
    schemas: {
      ApiResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Operation successful' },
          data: { type: 'object' },
          meta: { type: 'object' },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Error message' },
          data: { type: 'object' },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  tags: [
    { name: 'Health', description: 'System & Database connectivity endpoints' },
    { name: 'Authentication', description: 'Mobile OTP Authentication & Session Lifecycle' },
    { name: 'Users', description: 'User account management & addresses' },
    { name: 'Customers', description: 'Customer profiles and personal details' },
    { name: 'Partners', description: 'Partner onboarding, skills, service areas & KYC documents' },
    { name: 'Admin', description: 'Admin partner approval, document verification & audit trails' },
    { name: 'Vehicles', description: 'Fleet management, vehicle registration & KYC documents' },
    { name: 'Locations', description: 'Operational cities and serviceable areas' },
    { name: 'Drivers', description: 'Driver profile onboarding, KYC document uploads, invitations & shifts' },
    { name: 'Fleet Drivers', description: 'Fleet partner driver invitations, affiliations, and shift assignments' },
    { name: 'Admin Drivers', description: 'Administrative driver verification, dossier inspection, and governance' },
    { name: 'Workers', description: 'Worker profile onboarding, KYC document uploads, skills, invitations, affiliations & availability' },
    { name: 'Partner Workers', description: 'Partner worker invitations and non-exclusive multi-partner affiliations' },
    { name: 'Admin Workers', description: 'Administrative worker KYC verification, dossier inspection, and lifecycle governance' },
    { name: 'Services & Pricing', description: 'Service catalog, city rate cards, pricing rules, coupons & fare estimates' },
    { name: 'Shifting', description: 'Shifting inventory catalog and commercial vehicle types' },
    { name: 'Bookings & Dispatch', description: 'Booking creation, lifecycle transitions, partner matching & offer acceptance' },
    { name: 'Tracking', description: 'Real-time availability, GPS telemetry, breadcrumbs & nearby search' },
    { name: 'Payments & Wallets', description: 'Payment initiation/capture, refunds & partner wallet ledger' },
    { name: 'Notifications & Reviews', description: 'In-app notifications and two-way booking ratings/reviews' },
  ],
};

const options: swaggerJsdoc.Options = {
  swaggerDefinition,
  apis: [
    './src/routes/**/*.ts',
    './src/modules/**/*.ts',
  ],
};

export const swaggerSpec = swaggerJsdoc(options);
