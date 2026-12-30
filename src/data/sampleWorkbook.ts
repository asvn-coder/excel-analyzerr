import type { WorkbookState } from '../types';
import { buildSheetDataset } from '../utils/spreadsheet';

const EMPLOYEE_ROWS: unknown[][] = [
  ['Employee ID', 'Name', 'Department', 'Role', 'Location', 'Salary', 'Bonus', 'Performance', 'Join Date', 'Remote'],
  ['EMP-101', 'Aarav Sharma', 'Engineering', 'Senior Engineer', 'Bengaluru', '$118,000', '$12,500', 4.7, '2022-03-14', 'Yes'],
  ['EMP-102', 'Meera Patel', 'Product', 'Product Manager', 'Mumbai', '$105,000', '$9,800', 4.5, '2021-11-02', 'Yes'],
  ['EMP-103', 'Rohan Verma', 'Engineering', 'Backend Developer', 'Pune', '$92,000', '$7,500', 4.2, '2023-02-20', 'No'],
  ['EMP-104', 'Ananya Nair', 'Design', 'Lead Designer', 'Bengaluru', '$98,000', '$8,200', 4.8, '2021-06-18', 'Yes'],
  ['EMP-105', 'Vikram Joshi', 'Sales', 'Account Executive', 'Delhi', '$74,000', '$14,000', 4.1, '2022-09-05', 'No'],
  ['EMP-106', 'Priya Deshmukh', 'Marketing', 'Growth Lead', 'Mumbai', '$82,000', '$6,500', 4.3, '2023-04-11', 'Yes'],
  ['EMP-107', 'Kabir Mehta', 'Engineering', 'Staff Engineer', 'Bengaluru', '$142,000', '$18,000', 4.9, '2020-01-27', 'Yes'],
  ['EMP-108', 'Sneha Kulkarni', 'Finance', 'Financial Analyst', 'Pune', '$79,000', '$5,400', 4.0, '2022-07-19', 'No'],
  ['EMP-109', 'Aditya Rao', 'Sales', 'Regional Manager', 'Hyderabad', '$96,000', '$16,200', 4.4, '2021-03-08', 'No'],
  ['EMP-110', 'Neha Kapoor', 'HR', 'HR Business Partner', 'Delhi', '$68,000', '$4,200', 4.1, '2023-08-14', 'Yes'],
  ['EMP-111', 'Siddharth Iyer', 'Engineering', 'DevOps Engineer', 'Hyderabad', '$110,000', '$10,000', 4.6, '2022-01-10', 'Yes'],
  ['EMP-112', 'Ishita Banerjee', 'Design', 'UX Researcher', 'Kolkata', '$84,000', '$5,800', 4.3, '2023-05-22', 'Yes'],
  ['EMP-113', 'Arjun Malhotra', 'Product', 'Associate PM', 'Delhi', '$78,000', '', 3.9, '2024-01-15', 'No'],
  ['EMP-114', 'Kavya Reddy', 'Engineering', 'Frontend Engineer', 'Hyderabad', '$95,000', '$8,000', 4.5, '2022-10-03', 'Yes'],
  ['EMP-115', 'Nikhil Gupta', 'Sales', 'Sales Representative', 'Mumbai', '$62,000', '$9,500', 3.7, '2023-11-28', 'No'],
  ['EMP-116', 'Divya Menon', 'Finance', 'Senior Controller', 'Bengaluru', '$108,000', '$11,000', 4.6, '2020-08-12', 'Yes'],
  ['EMP-117', 'Rahul Saxena', 'Marketing', 'Content Strategist', 'Pune', '$69,000', '$4,500', 3.8, '2023-06-09', 'Yes'],
  ['EMP-118', 'Pooja Choudhary', 'Engineering', 'QA Lead', 'Bengaluru', '$88,000', '$6,800', 4.4, '2021-12-01', 'No'],
  ['EMP-119', 'Manish Tiwari', 'Operations', 'Operations Manager', 'Delhi', '$86,000', '$7,000', 4.2, '2022-04-25', 'No'],
  ['EMP-120', 'Tanvi Agarwal', 'Product', 'Senior PM', 'Mumbai', '$122,000', '$13,500', 4.8, '2020-09-17', 'Yes'],
  ['EMP-121', 'Karan Bhatia', 'Sales', 'Enterprise AE', 'Bengaluru', '$102,000', '$19,500', 4.6, '2021-05-03', 'No'],
  ['EMP-122', 'Riya Sen', 'Design', 'Product Designer', 'Kolkata', '$76,000', '$5,100', 4.1, '2023-09-11', 'Yes'],
  ['EMP-123', 'Harsh Vardhan', 'Engineering', 'ML Engineer', 'Hyderabad', '$128,000', '$15,000', 4.7, '2022-02-07', 'Yes'],
  ['EMP-124', 'Simran Kaur', 'HR', 'Talent Specialist', 'Delhi', '$64,000', '$3,900', '', '2024-02-19', 'Yes'],
];

const SALES_ROWS: unknown[][] = [
  ['Quarter', 'Region', 'Category', 'Units Sold', 'Revenue', 'Cost', 'Profit'],
  ['2025 Q1', 'North', 'Analytics Suite', 140, 84000, 39200, 44800],
  ['2025 Q1', 'South', 'Analytics Suite', 112, 67200, 31360, 35840],
  ['2025 Q1', 'East', 'Data Connector', 210, 42000, 18900, 23100],
  ['2025 Q1', 'West', 'Cloud Sync', 165, 57750, 24750, 33000],
  ['2025 Q2', 'North', 'Analytics Suite', 168, 100800, 47040, 53760],
  ['2025 Q2', 'South', 'Data Connector', 245, 49000, 22050, 26950],
  ['2025 Q2', 'East', 'Cloud Sync', 180, 63000, 27000, 36000],
  ['2025 Q2', 'West', 'Analytics Suite', 154, 92400, 43120, 49280],
  ['2025 Q3', 'North', 'Cloud Sync', 195, 68250, 29250, 39000],
  ['2025 Q3', 'South', 'Analytics Suite', 176, 105600, 49280, 56320],
  ['2025 Q3', 'East', 'Analytics Suite', 132, 79200, 36960, 42240],
  ['2025 Q3', 'West', 'Data Connector', 260, 52000, 23400, 28600],
  ['2025 Q4', 'North', 'Analytics Suite', 204, 122400, 57120, 65280],
  ['2025 Q4', 'South', 'Cloud Sync', 215, 75250, 32250, 43000],
  ['2025 Q4', 'East', 'Data Connector', 290, 58000, 26100, 31900],
  ['2025 Q4', 'West', 'Analytics Suite', 188, 112800, 52640, 60160],
];

export function createSampleWorkbook(): WorkbookState {
  const employeeSheet = buildSheetDataset('Employees', EMPLOYEE_ROWS);
  const salesSheet = buildSheetDataset('Regional Sales', SALES_ROWS);

  return {
    fileName: 'company_workforce_2025.xlsx',
    fileSizeBytes: 18432,
    isSample: true,
    sheets: [employeeSheet, salesSheet],
    activeSheetIndex: 0,
  };
}
