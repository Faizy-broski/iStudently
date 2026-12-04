"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TagsInput } from "@/components/ui/tags-input";
import { Badge } from "@/components/ui/badge";
import { MultiSelect } from "@/components/ui/multi-select";
import { StudentPhotoUpload } from "@/components/ui/student-photo-upload";
import { DatePicker } from "@/components/ui/date-picker";
import { Separator } from "@/components/ui/separator";
import { Combobox, ComboboxOption } from "@/components/ui/combobox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Plus, Trash2, Save, Loader2, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useCampus } from "@/context/CampusContext";
import { createStudent } from "@/lib/api/students";
import { searchParents, createParent, type Parent, type CreateParentDTO } from "@/lib/api/parents";
import { useGradeLevels, useSections } from "@/hooks/useAcademics";
import { generateFeeForNewStudent } from "@/lib/api/fees";
import FeeChallanModal from "@/components/admin/FeeChallanModal";
import * as servicesApi from "@/lib/api/services";
import { useSchoolSettings } from "@/hooks/useSchoolSettings";
import { getFieldDefinitions, getFieldLabel, getFieldOptions, CustomFieldDefinition } from "@/lib/api/custom-fields";
import { getFieldOrders, getEffectiveFieldOrder, DefaultFieldOrder } from '@/lib/utils/field-ordering';
import { useTranslations, useLocale } from "next-intl";
import { PermissionsSelect, applyPermissionProfile } from "@/components/shared/PermissionsSelect";
import {
  StudentFormData,
  Gender,
  BloodGroup,
  StudentStatus,
  EmergencyContact,
  CustomFieldCategory,
  CustomField,
  CustomFieldType,
} from "@/types";
import { randomDigits, generatePassword } from "@/lib/credentials";

// Zod Validation Schema
  // Validation Schema moved inside component to use translations

// Helper: Calculate exact age in years, months and days from a Date object
function calculateAge(birthDate: Date): { years: number; months: number; days: number } | null {
  if (!birthDate || isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let years = today.getFullYear() - birthDate.getFullYear();
  let months = today.getMonth() - birthDate.getMonth();
  let days = today.getDate() - birthDate.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonth = new Date(today.getFullYear(), today.getMonth(), 0);
    days += prevMonth.getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months, days };
}

// Standard Field Definitions with Sort Orders for Students
const STANDARD_FIELDS = [
  // PERSONAL INFORMATION (Category: personal)
  { id: 'firstName', label: 'first_name', type: 'text', category: 'personal', sort_order: 1, required: true, width: 'half' },
  { id: 'fatherName', label: "father_name", type: 'text', category: 'personal', sort_order: 2, required: true, width: 'half' },
  { id: 'grandfatherName', label: "grandfather_name", type: 'text', category: 'personal', sort_order: 3, required: false, width: 'half' },
  { id: 'lastName', label: 'last_name', type: 'text', category: 'personal', sort_order: 4, required: true, width: 'half' },
  { id: 'dateOfBirth', label: 'date_of_birth', type: 'date', category: 'personal', sort_order: 5, required: true, width: 'half' },
  { id: 'gender', label: 'gender', type: 'select', category: 'personal', sort_order: 6, required: true, width: 'half', options: ['male', 'female'] },
  { id: 'studentPhoto', label: 'student_photo', type: 'photo', category: 'personal', sort_order: 7, required: false, width: 'full' },
  { id: 'address', label: 'address', type: 'textarea', category: 'personal', sort_order: 8, required: false, width: 'full' },
  { id: 'email', label: 'email', type: 'email', category: 'personal', sort_order: 9, required: false, width: 'half' },
  { id: 'phoneNumber', label: 'phone_number', type: 'tel', category: 'personal', sort_order: 10, required: false, width: 'half' },
  { id: 'nationalId', label: 'national_id', type: 'text', category: 'personal', sort_order: 11, required: false, width: 'half' },
  // Printed on official report cards (Jahbadh grades)
  { id: 'nationality', label: 'nationality', type: 'text', category: 'personal', sort_order: 12, required: false, width: 'half' },
  { id: 'motherName', label: 'mother_name', type: 'text', category: 'personal', sort_order: 13, required: false, width: 'half' },
  { id: 'placeOfBirth', label: 'place_of_birth', type: 'text', category: 'personal', sort_order: 14, required: false, width: 'half' },
  { id: 'registrationNumber', label: 'registration_number', type: 'text', category: 'personal', sort_order: 15, required: false, width: 'half' },
  { id: 'enrollmentStatus', label: 'enrollment_status', type: 'select', category: 'personal', sort_order: 15.1, required: false, width: 'half', options: ['مستجد', 'معيد'] },
  { id: 'registrationType', label: 'registration_type', type: 'select', category: 'personal', sort_order: 15.2, required: false, width: 'half', options: ['نظامي', 'منازل'] },

  // ACADEMIC INFORMATION (Category: academic)
  { id: 'grade_level_id', label: 'grade_level', type: 'grade_select', category: 'academic', sort_order: 1, required: true, width: 'half' },
  { id: 'section_id', label: 'section', type: 'section_select', category: 'academic', sort_order: 2, required: true, width: 'half' },
  { id: 'admissionDate', label: 'admission_date', type: 'date', category: 'academic', sort_order: 3, required: true, width: 'half' },
  { id: 'previousSchoolHistory', label: 'previous_school', type: 'school_history', category: 'academic', sort_order: 4, required: false, width: 'full' },

  // MEDICAL INFORMATION (Category: medical)
  { id: 'bloodGroup', label: 'blood_group', type: 'select', category: 'medical', sort_order: 1, required: true, width: 'half', options: ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'] },
  { id: 'hasAllergies', label: 'has_allergies', type: 'checkbox', category: 'medical', sort_order: 2, required: false, width: 'half' },
  { id: 'allergiesList', label: 'allergies_list', type: 'tags', category: 'medical', sort_order: 3, required: false, width: 'full' },
  { id: 'medicalNotes', label: 'medical_notes', type: 'textarea', category: 'medical', sort_order: 4, required: false, width: 'full' },

  // FAMILY & EMERGENCY (Category: family)
  { id: 'linkedParentId', label: 'link_parent', type: 'parent_search', category: 'family', sort_order: 1, required: false, width: 'full' },
  { id: 'parentRelationType', label: 'relationship_type', type: 'select', category: 'family', sort_order: 2, required: false, width: 'half', options: ['father', 'mother', 'guardian', 'other'] },
  { id: 'emergencyContacts', label: 'emergency_contacts', type: 'emergency_contacts', category: 'family', sort_order: 3, required: false, width: 'full' },

  // SERVICES (Category: services)
  { id: 'selectedServices', label: 'school_services', type: 'service_select', category: 'services', sort_order: 1, required: false, width: 'full' },

  // SYSTEM (Category: system)
  { id: 'studentId', label: 'student_id', type: 'text', category: 'system', sort_order: 1, required: false, width: 'half' },
  { id: 'username', label: 'username', type: 'text', category: 'system', sort_order: 2, required: false, width: 'half' },
  { id: 'password', label: 'password', type: 'text', category: 'system', sort_order: 3, required: false, width: 'half' },
  { id: 'status', label: 'status', type: 'select', category: 'system', sort_order: 4, required: false, width: 'half', options: ['active', 'inactive', 'suspended'] },
];

interface AddStudentFormProps {
  onSuccess: () => void;
}

export function AddStudentForm({ onSuccess }: AddStudentFormProps) {
  const t = useTranslations("school.students");
  const tAdd = useTranslations("school.students.add_student");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { profile } = useAuth();
  const campusContext = useCampus();
  const selectedCampus = campusContext?.selectedCampus;
  const impersonatedSchoolId = typeof window !== 'undefined' ? sessionStorage.getItem('impersonatedSchoolId') : null;
  const activeSchoolId = selectedCampus?.id || impersonatedSchoolId || profile?.school_id || '';

  // API-based custom fields (replacing localStorage approach)
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  const [loadingFields, setLoadingFields] = useState(true);
  const [defaultFieldOrders, setDefaultFieldOrders] = useState<DefaultFieldOrder[]>([]);
  const [orderedStandardFields, setOrderedStandardFields] = useState(STANDARD_FIELDS);

  // A grade with zero sections is a single-class grade — the class IS the
  // grade, so section_id has nothing to point to and must not be required.
  // Read via ref (kept in sync below, once `sections`/`selectedGradeId` are
  // declared) rather than a useMemo dependency, since those are declared
  // further down this component and can't appear in this memo's deps array.
  const gradeHasNoSectionsRef = useRef(false);

  // Base field types stay permissive (optional) — presence is enforced below
  // via superRefine, driven by orderedStandardFields[].required, which a
  // campus admin can toggle per field on the Custom Fields page instead of
  // it being fixed in code. Format checks (min length, email shape, enum
  // membership) still apply whenever a value IS provided.
  const studentSchema = useMemo(() => {
    const emptyToUndefined = (val: unknown) =>
      val === null || (typeof val === 'string' && val.trim() === '') ? undefined : val;
    const isEmptyValue = (value: unknown) =>
      value === undefined || value === null ||
      (typeof value === 'string' && value.trim() === '') ||
      (Array.isArray(value) && value.length === 0);
    const requiredMessages: Record<string, string> = {
      firstName: t("validation.first_name_min"),
      fatherName: t("validation.father_name_min"),
      lastName: t("validation.last_name_min"),
      dateOfBirth: t("validation.dob_required"),
      gender: t("validation.gender_required"),
      grade_level_id: t("validation.grade_required"),
      section_id: t("validation.section_required"),
      admissionDate: t("validation.admission_date_required"),
      bloodGroup: t("validation.blood_group_required"),
      email: t("validation.email_required"),
    };

    return z.object({
      firstName: z.preprocess(emptyToUndefined, z.string().min(2, t("validation.first_name_min")).optional()),
      fatherName: z.preprocess(emptyToUndefined, z.string().min(2, t("validation.father_name_min")).optional()),
      grandfatherName: z.string().optional(),
      lastName: z.preprocess(emptyToUndefined, z.string().min(2, t("validation.last_name_min")).optional()),
      dateOfBirth: z.preprocess(emptyToUndefined, z.date().optional()),
      gender: z.preprocess(emptyToUndefined, z.enum(["male", "female"]).optional()),
      gradeLevel: z.string().optional(),
      grade_level_id: z.preprocess(emptyToUndefined, z.string().optional()),
      section_id: z.preprocess(emptyToUndefined, z.string().optional()),
      admissionDate: z.preprocess(emptyToUndefined, z.date().optional()),
      bloodGroup: z.preprocess(emptyToUndefined, z.enum(["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"]).optional()),
      hasAllergies: z.boolean(),
      allergiesList: z.array(z.string()).min(0),
      studentId: z.string(),
      username: z.string(),
      password: z.string(),
      status: z.enum(["active", "inactive", "suspended"]),
      studentPhoto: z.string().optional(),
      address: z.string().optional(),
      email: z.preprocess(emptyToUndefined, z.string().email(t("validation.email_invalid")).optional()),
      phoneNumber: z.string().optional(),
      previousSchoolHistory: z.object({
        schoolName: z.string(),
        transferDate: z.string(),
        lastGradeCompleted: z.string(),
      }),
      medicalNotes: z.string(),
      linkedParentId: z.string(),
      parentRelationType: z.enum(["father", "mother", "guardian", "other"]),
      emergencyContacts: z.array(z.object({
        name: z.string(),
        relationship: z.string(),
        phone: z.string(),
        address: z.string(),
      })),
    }).superRefine((data, ctx) => {
      const gradeHasNoSections = gradeHasNoSectionsRef.current;
      orderedStandardFields.forEach(field => {
        const isRequired = field.id === 'section_id' && gradeHasNoSections ? false : field.required;
        if (!isRequired) return;
        if (!(field.id in data)) return;
        const value = (data as Record<string, unknown>)[field.id];
        if (isEmptyValue(value)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [field.id],
            message: requiredMessages[field.id] || t("validation.field_required", { defaultValue: "This field is required" }),
          });
        }
      });
    });
  }, [t, orderedStandardFields]);
  const [activeTab, setActiveTab] = useState("personal");
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, any>>({});
  const [uniqueUserNum] = useState(() => randomDigits(6));

  // Keep for backward compatibility if needed
  const [customFieldTemplates, setCustomFieldTemplates] = useState<CustomFieldCategory[]>([]);

  const [parentSearchQuery, setParentSearchQuery] = useState("");
  const [parentOptions, setParentOptions] = useState<ComboboxOption[]>([]);
  const [isLoadingParents, setIsLoadingParents] = useState(false);

  // Use SWR hooks for grades and sections (cached, no refetch on navigation)
  const { gradeLevels: allGrades, loading: isLoadingGrades } = useGradeLevels();
  const { sections: allSections, loading: isLoadingSections } = useSections();
  const [selectedGradeId, setSelectedGradeId] = useState<string>("");

  // Filter grades and sections based on active status
  const grades = useMemo(() =>
    allGrades.filter((g) => g.is_active),
    [allGrades]
  );

  // Filter sections by selected grade and available seats
  const sections = useMemo(() =>
    allSections.filter((s) =>
      s.is_active &&
      s.grade_level_id === selectedGradeId &&
      // Show section if available_seats is unknown (API didn't return it) or if seats remain
      (s.available_seats === undefined || s.available_seats === null || s.available_seats > 0)
    ),
    [allSections, selectedGradeId]
  );

  // Keep the ref the schema's superRefine reads in sync every render.
  useEffect(() => {
    gradeHasNoSectionsRef.current = !!selectedGradeId && !isLoadingSections && sections.length === 0;
  });

  // Services State
  const { formatCurrency } = useSchoolSettings();
  const [services, setServices] = useState<servicesApi.SchoolService[]>([]);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);

  // Fee Generation State
  const [permissionProfileId, setPermissionProfileId] = useState('');
  const [generateFirstChallan, setGenerateFirstChallan] = useState(false);
  const [generatedFeeId, setGeneratedFeeId] = useState<string | null>(null);
  const [showChallanModal, setShowChallanModal] = useState(false);
  const [generatedCredentials, setGeneratedCredentials] = useState<{ username: string; password?: string } | null>(null);
  const [challanDueDate, setChallanDueDate] = useState<string>(() => {
    const nextMonth = new Date();
    nextMonth.setDate(10); // Due on 10th
    if (new Date().getDate() > 5) nextMonth.setMonth(nextMonth.getMonth() + 1);
    return nextMonth.toISOString().split('T')[0];
  });

  // Parent Creation State
  const [showNewParentForm, setShowNewParentForm] = useState(false);
  const [showParentPassword, setShowParentPassword] = useState(false);
  const [newParentData, setNewParentData] = useState<CreateParentDTO & { relationship: string }>({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    cnic: '',
    occupation: '',
    workplace: '',
    income: '',
    address: '',
    city: '',
    state: '',
    zip_code: '',
    country: '',
    password: '',
    relationship: 'Father'
  });

  // Load custom fields from API and grades on mount
  useEffect(() => {
    const loadCustomFields = async () => {
      try {
        const campusId = selectedCampus?.id;
        const [fieldsResponse, ordersResponse] = await Promise.all([
          getFieldDefinitions('student', campusId),
          getFieldOrders('student', undefined, campusId)
        ]);

        // Apply saved default field orders
        if (ordersResponse.success && ordersResponse.data) {
          setDefaultFieldOrders(ordersResponse.data);

          // Apply saved order + required overrides to STANDARD_FIELDS. Saved
          // rows are keyed by field.id (a stable identifier), not field.label
          // (which is just an i18n key) — matching on label would never hit.
          const orderedFields = STANDARD_FIELDS.map(field => {
            const categoryOrders = ordersResponse.data!.filter(o => o.category_id === field.category);
            const savedOrder = categoryOrders.find(o => o.field_label === field.id);
            if (!savedOrder) return field;

            return {
              ...field,
              sort_order: savedOrder.sort_order,
              required: typeof savedOrder.required === 'boolean' ? savedOrder.required : field.required,
            };
          });

          setOrderedStandardFields(orderedFields);
        }

        if (fieldsResponse.success && fieldsResponse.data) {
          setCustomFields(fieldsResponse.data);

          // Update active tab to the first ordered category
          const categoryOrderMap: Record<string, number> = {};
          fieldsResponse.data.forEach((field: CustomFieldDefinition) => {
            if (field.category_order !== undefined && !categoryOrderMap[field.category_id]) {
              categoryOrderMap[field.category_id] = field.category_order;
            }
          });

          const standardCategories = ['personal', 'academic', 'medical', 'family', 'system'];
          let minOrder = Infinity;
          let firstCategory = 'personal';

          standardCategories.forEach(cat => {
            const order = categoryOrderMap[cat] || (standardCategories.indexOf(cat) + 1);
            if (order < minOrder) {
              minOrder = order;
              firstCategory = cat;
            }
          });

          setActiveTab(firstCategory);

          // Clear localStorage templates when API fields load successfully
          // This ensures deleted fields from Supabase don't persist locally
          localStorage.removeItem('student_custom_field_templates');
        }
      } catch (err) {
        console.error("Error loading custom fields", err);
      } finally {
        setLoadingFields(false);
      }
    };

    loadCustomFields();
    fetchServices();

    // NOTE: localStorage templates are deprecated in favor of API-based custom fields
    // Keeping this for backward compatibility during transition, but it will be cleared
    // when API fields load successfully
    try {
      const saved = localStorage.getItem('student_custom_field_templates');
      if (saved) {
        const templates = JSON.parse(saved);
        setCustomFieldTemplates(templates);
      }
    } catch (error) {
      console.error('Error loading custom field templates:', error);
    }
  }, [selectedCampus?.id]);

  // Reset section when grade changes (since sections are filtered by useMemo)
  useEffect(() => {
    if (!selectedGradeId) {
      updateFormData("section_id", "");
    }
  }, [selectedGradeId]);

  // Reset grade and section when campus changes
  useEffect(() => {
    if (!selectedCampus?.id) {
      setSelectedGradeId("");
      updateFormData("grade_level_id", "");
      updateFormData("section_id", "");
    }
  }, [selectedCampus?.id]);

  const fetchServices = async () => {
    try {
      const result = await servicesApi.getServices(true, selectedCampus?.id);
      if (result.success && result.data) {
        setServices(result.data);
      }
    } catch (err) {
      console.error('Failed to fetch services:', err);
    }
  };

  // Fetch parents when search query changes
  useEffect(() => {
    const fetchParents = async () => {
      if (parentSearchQuery.length < 2) {
        setParentOptions([]);
        setIsLoadingParents(false);
        return;
      }

      setIsLoadingParents(true);
      try {
        console.log('Searching parents with query:', parentSearchQuery);
        const response = await searchParents(parentSearchQuery);
        console.log('Parent search response:', response);

        if (response.success && response.data) {
          const options: ComboboxOption[] = response.data.map((p: Parent) => {
            const fullName = [p.profile?.first_name, p.profile?.father_name, p.profile?.last_name].filter(Boolean).join(' ');
            const childrenCount = p.children?.length || 0;
            return {
              value: p.id,
              label: fullName || 'N/A',
              subtitle: `${p.profile?.email || 'No email'} • ${childrenCount} children`
            };
          });
          console.log('Parent options created:', options);
          setParentOptions(options);
        } else {
          console.log('No parent data in response');
          setParentOptions([]);
        }
      } catch (error) {
        console.error('Error fetching parents:', error);
        setParentOptions([]);
        toast.error('Failed to search parents');
      } finally {
        setIsLoadingParents(false);
      }
    };

    const debounceTimer = setTimeout(fetchParents, 300);
    return () => clearTimeout(debounceTimer);
  }, [parentSearchQuery]);

  const [formData, setFormData] = useState<StudentFormData>(() => ({
    // System & Identity
    studentId: `JEHZ-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`,
    username: "",
    password: generatePassword(),
    status: "active",

    // Personal Information (4 Name Fields)
    firstName: "",
    fatherName: "",
    grandfatherName: "",
    lastName: "",
    dateOfBirth: null,
    gender: null,
    nationalId: "",
    nationality: "",
    motherName: "",
    placeOfBirth: "",
    registrationNumber: "",
    enrollmentStatus: "",
    registrationType: "",
    studentPhoto: "",
    address: "",
    email: "",
    phoneNumber: "",

    // Academic Information
    gradeLevel: "",
    grade_level_id: "",
    section_id: "",
    admissionDate: new Date(),
    previousSchoolHistory: {
      schoolName: "",
      transferDate: "",
      lastGradeCompleted: "",
    },

    // Medical Information
    bloodGroup: null,
    hasAllergies: false,
    allergiesList: [],
    medicalNotes: "",

    // Family & Emergency
    linkedParentId: "",
    parentRelationType: "other" as "father" | "mother" | "guardian" | "other",
    emergencyContacts: [],

    // Custom Fields
    customCategories: [],
  }));

  const updateFormData = <K extends keyof StudentFormData>(field: K, value: StudentFormData[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // Auto-generate username from names and unique number
  useEffect(() => {
    if (formData.firstName && formData.lastName) {
      const cleanFirst = formData.firstName.toLowerCase().replace(/[^a-z0-9]/g, '');
      const cleanLast = formData.lastName.toLowerCase().replace(/[^a-z0-9]/g, '');
      updateFormData("username", `${cleanFirst}${cleanLast}${uniqueUserNum}`);
    }
  }, [formData.firstName, formData.lastName, uniqueUserNum]);

  const updateNestedField = (parent: string, field: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [parent]: {
        ...(prev[parent as keyof StudentFormData] as unknown as Record<string, string>),
        [field]: value,
      },
    }));
  };

  const addEmergencyContact = () => {
    setFormData((prev) => ({
      ...prev,
      emergencyContacts: [
        ...prev.emergencyContacts,
        { name: "", relationship: "", phone: "", address: "" },
      ],
    }));
  };

  const updateEmergencyContact = (index: number, field: keyof EmergencyContact, value: string) => {
    setFormData((prev) => ({
      ...prev,
      emergencyContacts: prev.emergencyContacts.map((contact, i) =>
        i === index ? { ...contact, [field]: value } : contact
      ),
    }));
  };

  const removeEmergencyContact = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      emergencyContacts: prev.emergencyContacts.filter((_, i) => i !== index),
    }));
  };

  const updateCustomFieldValue = (fieldId: string, value: any) => {
    setCustomFieldValues(prev => ({
      ...prev,
      [fieldId]: value
    }));
  };

  const handleSubmit = async () => {
    setFormErrors({});
    setIsSubmitting(true);

    try {
      // Validate with Zod
      const validatedData = studentSchema.parse(formData);

      // HANDLE PARENT CREATION/LINKING
      let finalLinkedParentId = formData.linkedParentId;
      let finalRelationType = formData.parentRelationType;

      if (showNewParentForm) {
        // Validate new parent data - CNIC and Address are mandatory
        if (!newParentData.first_name || !newParentData.last_name || !newParentData.relationship) {
          toast.error(tCommon("fill_required_fields"));
          setIsSubmitting(false);
          return;
        }
        if (!newParentData.cnic) {
          toast.error(tCommon("cnic_required"));
          setIsSubmitting(false);
          return;
        }
        if (!newParentData.address || !newParentData.city) {
          toast.error(tCommon("address_required"));
          setIsSubmitting(false);
          return;
        }

        // Create parent
        try {
          const parentResponse = await createParent({
            ...newParentData
          });
          if (parentResponse.success && parentResponse.data) {
            finalLinkedParentId = parentResponse.data.id;
            finalRelationType = newParentData.relationship.toLowerCase() as any;
            toast.success(tCommon("msg_parent_created"));
          } else {
            throw new Error(parentResponse.error || tCommon("msg_parent_create_failed"));
          }
        } catch (err: any) {
          toast.error(err.message);
          setIsSubmitting(false);
          return;
        }
      }

      // Prepare medical info
      const medicalInfo = {
        blood_group: formData.bloodGroup || undefined,
        allergies: formData.hasAllergies ? formData.allergiesList : [],
        notes: formData.medicalNotes || undefined,
      };

      // Prepare emergency contacts
      const emergencyContactsData = formData.emergencyContacts.map(ec => ({
        name: ec.name,
        relationship: ec.relationship,
        phone: ec.phone,
        address: ec.address,
      }));

      // Prepare custom fields from templates
    //   const customFieldsData: Record<string, any> = {};
    //   customFieldTemplates.forEach((category) => {
    //     const categoryData: Record<string, any> = {};
    //     category.fields.forEach((field) => {
    //       const value = customFieldValues[field.id];
    //       if (value !== undefined && value !== null && value !== '') {
    //         categoryData[field.id] = {
    //           label: field.label,
    //           type: field.type,
    //           value: value,
    //         };
    //       }
    //     });
    //     if (Object.keys(categoryData).length > 0) {
    //       customFieldsData[category.id] = {
    //         name: category.name,
    //         fields: categoryData,
    //       };
    //     }
    //   });
    const customFieldsData: Record<string, any> = {};
customFields.forEach((field) => {
  const value = customFieldValues[field.field_key];
  if (value !== undefined && value !== null && value !== '') {
    if (!customFieldsData[field.category_id]) {
      customFieldsData[field.category_id] = {};
    }
    customFieldsData[field.category_id][field.field_key] = {
      label: field.label,
      type: field.type,
      value: value,
    };
  }
});

      // Create student via API
      const response = await createStudent({
        student_number: validatedData.studentId,
        username: formData.username || undefined,
        first_name: validatedData.firstName ?? '', // schema marks names optional; required-ness comes from the field config
        father_name: validatedData.fatherName,
        grandfather_name: formData.grandfatherName || undefined,
        last_name: validatedData.lastName ?? '',
        email: validatedData.email || undefined,
        phone: validatedData.phoneNumber || undefined,
        password: formData.password || undefined,
        grade_level: grades.find(g => g.id === validatedData.grade_level_id)?.name || validatedData.gradeLevel || undefined,
        grade_level_id: validatedData.grade_level_id || undefined,
        section_id: validatedData.section_id || undefined,
        campus_id: activeSchoolId || undefined, // Assign to selected campus
        school_id: activeSchoolId || undefined,
        profile_photo_url: formData.studentPhoto || undefined, // NEW: Supabase storage URL
        gender: formData.gender || undefined,
        date_of_birth: formData.dateOfBirth?.toISOString(),
        national_id: formData.nationalId || undefined,
        nationality: formData.nationality || undefined,
        mother_name: formData.motherName || undefined,
        place_of_birth: formData.placeOfBirth || undefined,
        registration_number: formData.registrationNumber || undefined,
        enrollment_status: formData.enrollmentStatus || undefined,
        registration_type: formData.registrationType || undefined,
        medical_info: medicalInfo,
        custom_fields: {
          ...customFieldsData,
          personal: {
            date_of_birth: formData.dateOfBirth?.toISOString(),
            gender: formData.gender,
            address: formData.address,
            student_photo: formData.studentPhoto,
          },
          academic: {
            admission_date: formData.admissionDate?.toISOString(),
            previous_school: formData.previousSchoolHistory,
          },
          family: {
            linked_parent_id: finalLinkedParentId,
            parent_relation_type: finalRelationType,
            emergency_contacts: emergencyContactsData,
          },
          system: {
            username: formData.username,
            status: formData.status,
          },
        },
      });

      if (response.success && response.data) {
        const permError = await applyPermissionProfile('student', permissionProfileId, response.data.id);
        if (permError) toast.warning(`Student created, but permissions were not applied: ${permError}. You can set them on the student's page.`, { duration: 12000 });
        // Surface auto-generated username/password (issued when no email/username
        // was supplied) so the admin can hand them to the student.
        if (response.data.generated_username) {
          setGeneratedCredentials({
            username: response.data.generated_username,
            password: response.data.generated_password,
          });
        }

        // SUBSCRIBE TO SERVICES if any selected
        if (selectedServices.length > 0) {
          try {
            await servicesApi.subscribeStudentToServices(response.data.id, selectedServices);
            toast.success("Student subscribed to selected services");
          } catch (svcErr) {
            console.error("Service subscription failed:", svcErr);
            toast.warning("Student created but service subscription failed");
          }
        }

        // GENERATE FIRST FEE CHALLAN if enabled
        if (generateFirstChallan && formData.grade_level_id) {
          try {
            const now = new Date();
            const feeMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            const academicYear = now.getMonth() >= 3
              ? `${now.getFullYear()}-${now.getFullYear() + 1}`
              : `${now.getFullYear() - 1}-${now.getFullYear()}`;

            const generatedFee = await generateFeeForNewStudent({
              student_id: response.data.id,
              grade_id: formData.grade_level_id,
              service_ids: selectedServices,
              academic_year: academicYear,
              fee_month: feeMonth,
              due_date: challanDueDate
            });
            toast.success("First fee challan generated!");

            // Show the challan modal for immediate print
            if (generatedFee?.id) {
              setGeneratedFeeId(generatedFee.id);
              setShowChallanModal(true);
              setIsSubmitting(false);
              return; // Don't call onSuccess yet — let user print/close the modal first
            }
          } catch (feeErr) {
            console.error("Fee generation failed:", feeErr);
            toast.warning("Student created but fee challan generation failed");
          }
        }

        toast.success(tAdd("msg_enroll_success"));
        if (!response.data.generated_username) {
          onSuccess();
        }
      } else {
        toast.error(response.error || tAdd("msg_enroll_error"));
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        const errors: Record<string, string> = {};
        error.issues.forEach((err: z.ZodIssue) => {
          if (err.path) {
            errors[err.path[0].toString()] = err.message;
          }
        });
        setFormErrors(errors);

        // Validation errors

        // Count errors by tab
        const errorsByTab = {
          personal: ['firstName', 'lastName', 'dateOfBirth', 'gender'].filter(f => errors[f]).length,
          academic: ['grade_level_id', 'section_id', 'admissionDate'].filter(f => errors[f]).length,
          medical: ['bloodGroup', 'allergiesList'].filter(f => errors[f]).length,
          family: ['emergencyContacts'].filter(f => errors[f]).length
        };

        // Switch to first tab with errors
        if (errorsByTab.personal > 0) {
          setActiveTab("personal");
          toast.error(tCommon("errors_in_tab", { tab: tAdd("personal_tab"), count: errorsByTab.personal }));
        } else if (errorsByTab.academic > 0) {
          setActiveTab("academic");
          toast.error(tCommon("errors_in_tab", { tab: tAdd("academic_tab"), count: errorsByTab.academic }));
        } else if (errorsByTab.medical > 0) {
          setActiveTab("medical");
          toast.error(tCommon("errors_in_tab", { tab: tAdd("medical_tab"), count: errorsByTab.medical }));
        } else if (errorsByTab.family > 0) {
          setActiveTab("family");
          toast.error(tCommon("errors_in_tab", { tab: tAdd("family_tab"), count: errorsByTab.family }));
        } else {
          toast.error(tCommon("validation_failed"));
        }
      } else {
        toast.error(tCommon("error_occurred"));
        console.error('❌ Submission error:', error);
      }
    } finally {
      setIsSubmitting(false);
    }
  };


  const getFieldError = (fieldName: string): string | undefined => {
    return formErrors[fieldName];
  };

  // Merge & Sort Fields Logic (like AddParentForm)
  const getMergedFields = (categories: string[]) => {
    // 1. Filter standard fields by category (using ordered fields)
    const relevantStandard = orderedStandardFields.filter(f => categories.includes(f.category));

    // 2. Filter and map custom fields
    const relevantCustom = customFields
      .filter(f => categories.includes(f.category_id))
      .map(f => {
        const finalSortOrder = f.sort_order !== undefined && f.sort_order !== null ? f.sort_order : 1000;
        return {
          ...f,
          isCustom: true,
          id: f.field_key,
          category: f.category_id,
          width: f.type === 'long-text' ? 'full' : 'half' as 'full' | 'half' | 'third',
          sort_order: finalSortOrder
        };
      });

    // 3. Merge
    const merged = [...relevantStandard, ...relevantCustom];

    // 4. Sort by sort_order
    const sorted = merged.sort((a, b) => {
      const aOrder = a.sort_order !== undefined && a.sort_order !== null ? a.sort_order : 1000;
      const bOrder = b.sort_order !== undefined && b.sort_order !== null ? b.sort_order : 1000;
      return aOrder - bOrder;
    });

    return sorted;
  };

  // Render a single field (standard or custom)
  const renderField = (field: any) => {
    const isCustom = !!field.isCustom;
    // For custom fields use the (locale-aware) label; for standard fields translate via messages
    const fieldDisplayLabel = isCustom ? getFieldLabel(field, locale) : t(`fields.${field.label}` as Parameters<typeof t>[0]);
    // Initialize multi-select fields as arrays
    const defaultValue = field.type === 'multi-select' ? [] : '';
    const value = isCustom ? (customFieldValues[field.field_key] ?? defaultValue) : (formData[field.id as keyof StudentFormData] ?? defaultValue);

    const handleChange = (val: any) => {
      if (isCustom) {
        setCustomFieldValues(prev => ({ ...prev, [field.field_key]: val }));
      } else {
        updateFormData(field.id as keyof StudentFormData, val);
      }
    };

    const error = isCustom ? formErrors[`custom_${field.field_key}`] : getFieldError(field.id);

    const widthClass = field.width === 'full' ? 'col-span-1 md:col-span-2' :
      field.width === 'third' ? 'col-span-1 md:col-span-1 lg:col-span-1' :
        'col-span-1';

    const wrapperClass = `${widthClass} space-y-2`;

    // Handle special field types (non-custom, complex rendering)
    if (!isCustom) {
      // Photo upload
      if (field.type === 'photo') {
        return (
          <div key={field.id} className={wrapperClass}>
            <Label>{t("fields." + field.label)}</Label>
            <StudentPhotoUpload
              value={formData.studentPhoto || ''}
              onChange={(url) => updateFormData("studentPhoto", url)}
              schoolId={activeSchoolId}
              label={tCommon("click_to_upload")}
            />
            {error && <p className="text-sm text-red-500">{error}</p>}
          </div>
        );
      }

      // Grade select
      if (field.type === 'grade_select') {
        return (
          <div key={field.id} className={wrapperClass}>
            <Label htmlFor={field.id}>
              {fieldDisplayLabel} {field.required && <span className="text-red-500">*</span>}
            </Label>
            <Select
              value={selectedGradeId}
              onValueChange={(value) => {
                setSelectedGradeId(value);
                updateFormData("grade_level_id", value);
                updateFormData("section_id", "");
              }}
              disabled={isLoadingGrades}
            >
              <SelectTrigger className={error ? "border-red-500" : ""}>
                <SelectValue placeholder={isLoadingGrades ? "Loading grades..." : "Select grade level"} />
              </SelectTrigger>
              <SelectContent>
                {grades.map((grade) => (
                  <SelectItem key={grade.id} value={grade.id}>
                    {grade.name} ({grade.sections_count} sections, {grade.students_count} students)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {error && <p className="text-sm text-red-500">{error}</p>}
          </div>
        );
      }

      // Section select
      if (field.type === 'section_select') {
        return (
          <div key={field.id} className={wrapperClass}>
            <Label htmlFor={field.id}>
              {fieldDisplayLabel} {field.required && !gradeHasNoSections && <span className="text-red-500">*</span>}
            </Label>
            <Select
              value={formData.section_id || ""}
              onValueChange={(value) => updateFormData("section_id", value)}
              disabled={!selectedGradeId || isLoadingSections}
            >
              <SelectTrigger className={error ? "border-red-500" : ""}>
                <SelectValue
                  placeholder={
                    !selectedGradeId ? t("select_grade_first") :
                      isLoadingSections ? tCommon("loading") :
                        sections.length === 0 ? t("no_sections_available") : tCommon("select_section")
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {sections.map((section) => {
                  const seats = section.available_seats ?? (section.capacity - section.current_strength)
                  return (
                    <SelectItem key={section.id} value={section.id}>
                      {section.name} — {seats}/{section.capacity} seats available
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
            {selectedGradeId && sections.length === 0 && !isLoadingSections && (
              <p className="text-sm text-muted-foreground">{t("no_sections_available_grade")}</p>
            )}
            {error && <p className="text-sm text-red-500">{error}</p>}
          </div>
        );
      }

      // School history (complex field)
      if (field.type === 'school_history') {
        return (
          <div key={field.id} className="col-span-1 md:col-span-2 space-y-4">
            <Separator className="my-4" />
            <h3 className="font-semibold text-[#022172] dark:text-white">{t("fields.previous_school")}</h3>
            <div className="space-y-2">
              <Label htmlFor="previousSchoolName">{t("previous_school_name")}</Label>
              <Input
                id="previousSchoolName"
                value={formData.previousSchoolHistory.schoolName}
                onChange={(e) => updateNestedField("previousSchoolHistory", "schoolName", e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="transferDate">{t("transfer_date")}</Label>
                <Input
                  id="transferDate"
                  type="date"
                  value={formData.previousSchoolHistory.transferDate}
                  onChange={(e) => updateNestedField("previousSchoolHistory", "transferDate", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastGradeCompleted">{t("last_grade_completed")}</Label>
                <Input
                  id="lastGradeCompleted"
                  value={formData.previousSchoolHistory.lastGradeCompleted}
                  onChange={(e) => updateNestedField("previousSchoolHistory", "lastGradeCompleted", e.target.value)}
                />
              </div>
            </div>
          </div>
        );
      }

      // Tags input for allergies
      if (field.type === 'tags') {
        return (
          <div key={field.id} className={wrapperClass}>
            <Label>{t("fields." + field.label)}</Label>
            <TagsInput
              value={formData.allergiesList || []}
              onChange={(tags) => updateFormData("allergiesList", tags)}
              placeholder={t("add_tag", { name: t("fields." + field.label).toLowerCase() })}
            />
            {error && <p className="text-sm text-red-500">{error}</p>}
          </div>
        );
      }

      // These complex types are rendered separately, return null here
      if (['parent_search', 'emergency_contacts', 'service_select'].includes(field.type)) {
        return null;
      }
    }

    // Standard rendering for text, select, date, checkbox, textarea types
    return (
      <div key={field.id} className={wrapperClass}>
        <Label htmlFor={field.id}>
          {fieldDisplayLabel} {field.required && <span className="text-red-500">*</span>}
        </Label>

        {(field.type === 'text' || field.type === 'email' || field.type === 'number' || field.type === 'tel') ? (
          <Input
            id={field.id}
            type={field.type}
            value={value}
            onKeyDown={(e) => {
              const nav = ['Backspace','Delete','Tab','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'];
              if (e.ctrlKey || e.metaKey) return;
              if (nav.includes(e.key)) return;
              if (field.type === 'tel' && !/[0-9+\-() ]/.test(e.key)) e.preventDefault();
              if (field.type === 'number' && !/[0-9.]/.test(e.key)) e.preventDefault();
            }}
            onChange={(e) => {
              let val = e.target.value;
              if (field.type === 'tel') val = val.replace(/[^0-9+\-() ]/g, '');
              if (field.type === 'number') val = val.replace(/[^0-9.]/g, '');
              handleChange(val);
            }}
            placeholder={field.placeholder || t("enter_field", { name: fieldDisplayLabel.toLowerCase() })}
            className={error ? "border-red-500" : ""}
          />
        ) : field.type === 'textarea' || field.type === 'long-text' ? (
          <Textarea
            id={field.id}
            value={value}
            onChange={(e) => handleChange(e.target.value)}
            placeholder={field.placeholder}
            className={error ? "border-red-500" : ""}
            rows={3}
          />
        ) : field.type === 'select' ? (
          <Select value={value} onValueChange={handleChange}>
            <SelectTrigger className={error ? "border-red-500" : ""}>
              <SelectValue placeholder={tCommon("select_item", { item: fieldDisplayLabel.toLowerCase() })} />
            </SelectTrigger>
            <SelectContent>
              {field.options && field.options.length > 0 ? (
                getFieldOptions(field, locale).map(({ value: opt, label: arOrEnLabel }) => (
                  <SelectItem key={opt} value={opt}>
                    {/* Custom fields' options_ar (per-option Arabic translation) takes
                        priority; falls back to this pre-existing global fields.<opt>
                        i18n lookup (only ever matched built-in, non-custom option sets),
                        then the raw capitalized English value. */}
                    {arOrEnLabel !== opt ? arOrEnLabel : t.has("fields." + opt) ? t("fields." + opt) : (opt.charAt(0).toUpperCase() + opt.slice(1))}
                  </SelectItem>
                ))
              ) : (
                <SelectItem value="no-options" disabled>
                  No options available
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        ) : field.type === 'date' ? (
          <div className="space-y-1.5">
            <DatePicker
              value={value || undefined}
              onChange={(date) => handleChange(date || null)}
              placeholder={tCommon("select_item", { item: fieldDisplayLabel.toLowerCase() })}
            />
            {field.id === 'dateOfBirth' && value instanceof Date && (() => {
              const age = calculateAge(value);
              return age ? (
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#022172]/8 dark:bg-[#57A3CC]/15 px-2.5 py-0.5 text-xs font-medium text-[#022172] dark:text-[#57A3CC] border border-[#022172]/15 dark:border-[#57A3CC]/25">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><circle cx="12" cy="8" r="4" /><path strokeLinecap="round" strokeLinejoin="round" d="M4 20c0-4 3.6-7 8-7s8 3 8 7" /></svg>
                    {age.years}y {age.months}m {age.days}d
                  </span>
                  <span className="text-xs text-muted-foreground">{tAdd("age_label")}</span>
                </div>
              ) : null;
            })()}
          </div>
        ) : field.type === 'checkbox' ? (
          <div className="flex items-center space-x-2 pt-2">
            <Checkbox checked={!!value} onCheckedChange={handleChange} id={field.id} />
            <label htmlFor={field.id} className="text-sm cursor-pointer rtl:mr-2">{fieldDisplayLabel}</label>
          </div>
        ) : field.type === 'file' ? (
          <div className="space-y-2">
            <Input
              type="file"
              id={field.id}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  // You can implement actual file upload here
                  // For now, store the file name
                  handleChange(file.name);
                }
              }}
              className={error ? "border-red-500" : ""}
            />
            {value && (
              <p className="text-xs text-muted-foreground">Current: {value}</p>
            )}
          </div>
        ) : field.type === 'multi-select' ? (
          <MultiSelect
            options={field.options || []}
            value={Array.isArray(value) ? value : (value ? [value] : [])}
            onChange={handleChange}
            placeholder={tCommon("select_item", { item: fieldDisplayLabel.toLowerCase() })}
          />
        ) : null}

        {field.id === 'email' && !field.required && !value && (
          <p className="text-xs text-muted-foreground">
            {tAdd("help_email_optional", { defaultValue: "Leave blank — student will log in with an auto-generated username." })}
          </p>
        )}
        {field.help && <p className="text-xs text-muted-foreground">{field.help}</p>}
        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    );
  };

  const renderCustomFieldInput = (field: CustomField) => {
    const value = customFieldValues[field.id];

    switch (field.type) {
      case "text":
        return (
          <Input
            value={value || ""}
            onChange={(e) => updateCustomFieldValue(field.id, e.target.value)}
            placeholder={`Enter ${field.label}`}
            required={field.required}
          />
        );
      case "long-text":
        return (
          <Textarea
            value={value || ""}
            onChange={(e) => updateCustomFieldValue(field.id, e.target.value)}
            placeholder={`Enter ${field.label}`}
            required={field.required}
            rows={3}
          />
        );
      case "number":
        return (
          <Input
            type="number"
            value={value || ""}
            onChange={(e) => updateCustomFieldValue(field.id, e.target.value)}
            placeholder={`Enter ${field.label}`}
            required={field.required}
          />
        );
      case "date":
        return (
          <DatePicker
            value={value ? new Date(value) : undefined}
            onChange={(date) => updateCustomFieldValue(field.id, date?.toISOString())}
            placeholder={`Select ${field.label}`}
          />
        );
      case "checkbox":
        return (
          <div className="flex items-center space-x-2">
            <Checkbox
              checked={value || false}
              onCheckedChange={(checked) => updateCustomFieldValue(field.id, checked)}
            />
            <span className="text-sm">{field.label}</span>
          </div>
        );
      case "select":
        return (
          <Select
            value={value || ""}
            onValueChange={(val) => updateCustomFieldValue(field.id, val)}
          >
            <SelectTrigger>
              <SelectValue placeholder={`Select ${field.label}`} />
            </SelectTrigger>
            <SelectContent>
              {field.options?.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      case "multi-select":
        return (
          <TagsInput
            value={value || []}
            onChange={(tags) => updateCustomFieldValue(field.id, tags)}
            placeholder={`Add ${field.label}`}
          />
        );
      case "file":
        return (
          <Input
            type="url"
            value={String(value || "")}
            onChange={(e) => updateCustomFieldValue(field.id, e.target.value)}
            placeholder={`Enter URL for ${field.label}`}
          />
        );
      default:
        return null;
    }
  };

  // Get custom fields for a specific standard category
  const getCustomFieldsForCategory = (categoryId: string) => {
    // First try API-based custom fields (authoritative source)
    const apiFields = customFields.filter(f => f.category_id === categoryId);
    if (apiFields.length > 0) {
      // Map API fields to match template structure for backward compatibility
      return apiFields.map(f => ({
        id: f.field_key,
        label: f.label,
        type: f.type,
        value: '', // Initialize with empty value
        required: f.required,
        options: f.options || []
      }));
    }

    // Fallback to localStorage templates (legacy)
    const category = customFieldTemplates.find(cat => cat.id === categoryId);
    return category?.fields || [];
  };

  // Render custom fields section for a category
  const renderCustomFieldsSection = (categoryId: string) => {
    const fields = getCustomFieldsForCategory(categoryId);
    if (fields.length === 0) return null;

    return (
      <div className="pt-4 mt-4 border-t space-y-4">
        <h4 className="text-sm font-semibold text-[#022172]">Additional Fields</h4>
        {fields.map((field) => (
          <div key={field.id} className="space-y-2">
            <Label>
              {field.label}
              {field.required && <span className="text-red-500 ml-1">*</span>}
            </Label>
            {renderCustomFieldInput(field)}
            {getFieldError(field.id) && (
              <p className="text-sm text-red-500">{getFieldError(field.id)}</p>
            )}
          </div>
        ))}
      </div>
    );
  };

  // Define tab order for navigation - use category_order from database
  const getTabsInOrder = () => {
    const standardCategories = ['personal', 'academic', 'medical', 'family', 'system'];

    // Get category order from custom fields
    const categoryOrderMap: Record<string, number> = {};
    customFields.forEach(field => {
      if (field.category_order !== undefined && !categoryOrderMap[field.category_id]) {
        categoryOrderMap[field.category_id] = field.category_order;
      }
    });

    // Create array with categories and their order
    const categoriesWithOrder = standardCategories.map(cat => ({
      id: cat,
      order: categoryOrderMap[cat] || (standardCategories.indexOf(cat) + 1)
    }));

    // Sort by order
    categoriesWithOrder.sort((a, b) => a.order - b.order);

    // Add services (always after categories) and custom if needed
    const orderedTabs = categoriesWithOrder.map(c => c.id);
    orderedTabs.push('services');
    if (hasNonStandardCategories) {
      orderedTabs.push('custom');
    }

    return orderedTabs;
  };

  const hasNonStandardCategories = customFieldTemplates.some(
    cat => !['personal', 'academic', 'medical', 'family', 'system'].includes(cat.id)
  );
  const tabs = getTabsInOrder();
  const currentTabIndex = tabs.indexOf(activeTab);
  const isFirstTab = currentTabIndex === 0;
  const isLastTab = currentTabIndex === tabs.length - 1;

  // A grade with zero sections is a single-class grade — the class IS the
  // grade, so section_id has nothing to point to and must not be required.
  const gradeHasNoSections = !!selectedGradeId && !isLoadingSections && sections.length === 0;

  // Validate required fields for current tab
  const isStandardFieldRequired = (fieldId: string): boolean => {
    if (fieldId === 'section_id' && gradeHasNoSections) return false;
    return orderedStandardFields.find(f => f.id === fieldId)?.required ?? true;
  };

  const validateCurrentTab = (): boolean => {
    const errors: Record<string, string> = {};

    if (activeTab === 'personal') {
      if (isStandardFieldRequired('firstName') && (!formData.firstName || formData.firstName.length < 2)) {
        errors.firstName = t("validation.first_name_min");
      }
      if (isStandardFieldRequired('fatherName') && (!formData.fatherName || formData.fatherName.length < 2)) {
        errors.fatherName = t("validation.father_name_min");
      }
      if (isStandardFieldRequired('lastName') && (!formData.lastName || formData.lastName.length < 2)) {
        errors.lastName = t("validation.last_name_min");
      }
      if (isStandardFieldRequired('dateOfBirth') && !formData.dateOfBirth) {
        errors.dateOfBirth = t("validation.dob_required");
      }
      if (isStandardFieldRequired('gender') && !formData.gender) {
        errors.gender = t("validation.gender_required");
      }
      if (isStandardFieldRequired('email') && (!formData.email || formData.email.trim() === '')) {
        errors.email = t("validation.email_required");
      } else if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
        errors.email = t("validation.email_invalid");
      }
      // Validate custom fields in personal category (API-based)
      customFields
        .filter(f => f.category_id === 'personal' && f.required)
        .forEach((field) => {
          const value = customFieldValues[field.field_key];
          if (!value || (Array.isArray(value) && value.length === 0) || value === '') {
            errors[`custom_${field.field_key}`] = t('validation.field_required', { field: field.label });
          }
        });
    } else if (activeTab === 'academic') {
      if (isStandardFieldRequired('grade_level_id') && !formData.grade_level_id) {
        errors.grade_level_id = t("validation.grade_required");
      }
      if (isStandardFieldRequired('section_id') && !formData.section_id) {
        errors.section_id = t("validation.section_required");
      }
      if (isStandardFieldRequired('admissionDate') && !formData.admissionDate) {
        errors.admissionDate = t("validation.admission_date_required");
      }
      // Validate custom fields in academic category (API-based)
      customFields
        .filter(f => f.category_id === 'academic' && f.required)
        .forEach((field) => {
          const value = customFieldValues[field.field_key];
          if (!value || (Array.isArray(value) && value.length === 0) || value === '') {
            errors[`custom_${field.field_key}`] = t('validation.field_required', { field: field.label });
          }
        });
    } else if (activeTab === 'medical') {
      if (isStandardFieldRequired('bloodGroup') && !formData.bloodGroup) {
        errors.bloodGroup = t("validation.blood_group_required");
      }
      if (formData.hasAllergies && formData.allergiesList.length === 0) {
        errors.allergiesList = t("validation.allergies_required");
      }
      // Validate custom fields in medical category (API-based)
      customFields
        .filter(f => f.category_id === 'medical' && f.required)
        .forEach((field) => {
          const value = customFieldValues[field.field_key];
          if (!value || (Array.isArray(value) && value.length === 0) || value === '') {
            errors[`custom_${field.field_key}`] = t('validation.field_required', { field: field.label });
          }
        });
    } else if (activeTab === 'family') {
      // Validate custom fields in family category (API-based)
      customFields
        .filter(f => f.category_id === 'family' && f.required)
        .forEach((field) => {
          const value = customFieldValues[field.field_key];
          if (!value || (Array.isArray(value) && value.length === 0) || value === '') {
            errors[field.field_key] = t('validation.field_required', { field: field.label });
          }
        });
    } else if (activeTab === 'system') {
      // Validate custom fields in system category (API-based)
      customFields
        .filter(f => f.category_id === 'system' && f.required)
        .forEach((field) => {
          const value = customFieldValues[field.field_key];
          if (!value || (Array.isArray(value) && value.length === 0) || value === '') {
            errors[field.field_key] = t('validation.field_required', { field: field.label });
          }
        });
    } else if (activeTab === 'custom') {
      // Validate required custom fields in non-standard categories (API-based)
      customFields
        .filter(f =>
          !['personal', 'academic', 'medical', 'family', 'system'].includes(f.category_id) &&
          f.required
        )
        .forEach((field) => {
          const value = customFieldValues[field.field_key];
          if (!value || (Array.isArray(value) && value.length === 0) || value === '') {
            errors[field.field_key] = t('validation.field_required', { field: field.label });
          }
        });
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      const errorCount = Object.keys(errors).length;
      // Show error labels instead of IDs
      const errorLabels = Object.values(errors).slice(0, 3).join('; ');
      console.log(`❌ Validation failed on ${activeTab} tab:`, errors);
      toast.error(tCommon("errors_in_tab", { count: errorCount, tab: getStepTitle() }));
      return false;
    }

    setFormErrors({});
    console.log(`✅ ${activeTab} tab validated successfully`);
    return true;
  };

  const handleNext = () => {
    if (!isLastTab && validateCurrentTab()) {
      setActiveTab(tabs[currentTabIndex + 1]);
    }
  };

  const handlePrevious = () => {
    if (!isFirstTab) {
      setActiveTab(tabs[currentTabIndex - 1]);
    }
  };

  const getStepTitle = () => {
    const titles: Record<string, string> = {
      personal: tAdd("personal_tab"),
      academic: tAdd("academic_tab"),
      medical: tAdd("medical_tab"),
      family: tAdd("family_tab"),
      services: tAdd("services_tab"),
      system: tAdd("system_tab"),
      custom: tAdd("additional_tab")
    };
    return titles[activeTab] || '';
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'Enter') {
      const target = e.target as HTMLElement;
      // Allow Enter in textareas
      if (target.tagName === 'TEXTAREA') {
        return;
      }
      // Allow Enter in TagsInput (for adding tags)
      if (target.closest('[data-tags-input]')) {
        return;
      }
      // Always prevent default Enter behavior to stop form auto-submission
      e.preventDefault();
      // Move to next step if not on last tab
      if (!isLastTab) {
        handleNext();
      }
      // On last tab, do nothing - user must click the submit button explicitly
    }
  };

  // Show loading state while custom fields load to prevent flicker
  if (loadingFields) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#022172] mr-2 rtl:ml-2 rtl:mr-0"></div>
        <span className="text-[#022172] font-medium">{tCommon("loading")}...</span>
      </div>
    );
  }

  return (
    <>
      <form
        onSubmit={(e) => e.preventDefault()}
      onKeyDown={handleKeyDown}
      className="space-y-6"
    >
      {/* Progress Indicator */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-[#022172] dark:text-blue-300">
            {tCommon("step_x_of_y", { x: currentTabIndex + 1, y: tabs.length })}
          </span>
          <span className="text-sm text-muted-foreground">
            {getStepTitle()}
          </span>
        </div>
        <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
          <div
            className="bg-gradient-to-r from-[#57A3CC] to-[#022172] h-2 rounded-full transition-all duration-300"
            style={{ width: `${((currentTabIndex + 1) / tabs.length) * 100}%` }}
          />
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>

        {/* Personal Information Tab */}
        <TabsContent value="personal" className="space-y-4 mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-[#022172] dark:text-white">{tAdd("personal_tab")}</CardTitle>
              <CardDescription>{tAdd("personal_desc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Render merged standard + custom fields inline, sorted by sort_order */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {getMergedFields(['personal']).map(renderField)}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Academic Information Tab */}
        <TabsContent value="academic" className="space-y-4 mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-[#022172] dark:text-white">{tAdd("academic_tab")}</CardTitle>
              <CardDescription>{tAdd("academic_desc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Render merged standard + custom fields inline, sorted by sort_order */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {getMergedFields(['academic']).map(renderField)}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Medical Information Tab */}
        <TabsContent value="medical" className="space-y-4 mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-[#022172] dark:text-white">{tAdd("medical_tab")}</CardTitle>
              <CardDescription>{tAdd("medical_desc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Render merged standard + custom fields inline, sorted by sort_order */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {getMergedFields(['medical']).map(renderField)}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Services Tab - NEW */}
        <TabsContent value="services" className="space-y-4 mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-[#022172] dark:text-white">{tAdd("services_tab")}</CardTitle>
              <CardDescription>{tAdd("services_desc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {services.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  {tAdd("no_services_available")}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {services.map((service) => {
                    const isSelected = selectedServices.includes(service.id);
                    // Find charge for selected grade if available
                    const gradeCharge = service.grade_charges?.find(gc => gc.grade_level_id === formData.grade_level_id);
                    const amount = gradeCharge ? gradeCharge.charge_amount : service.default_charge;

                    return (
                      <div
                        key={service.id}
                        className={`border rounded-lg p-4 cursor-pointer transition-colors ${isSelected ? 'border-[#022172] bg-blue-50 dark:bg-blue-950/30 dark:border-blue-400' : 'hover:border-gray-400 dark:border-gray-600 dark:hover:border-gray-400'}`}
                        onClick={() => {
                          if (isSelected) {
                            setSelectedServices(prev => prev.filter(id => id !== service.id));
                          } else {
                            setSelectedServices(prev => [...prev, service.id]);
                          }
                        }}
                      >
                        <div className="flex items-start justify-between">
                          <div className="space-y-1">
                            <div className="font-medium flex items-center">
                              {service.name}
                              {service.is_mandatory && <span className="ml-2 rtl:mr-2 rtl:ml-0 text-xs bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-400 px-1.5 py-0.5 rounded">{tCommon("mandatory")}</span>}
                            </div>
                            <div className="text-sm text-muted-foreground capitalize">{tCommon("freq_" + service.charge_frequency)} {tCommon("charge")}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold text-[#022172] dark:text-blue-300">{formatCurrency(amount)}</div>
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={(checked) => {
                                setSelectedServices(prev =>
                                  checked
                                    ? [...prev, service.id]
                                    : prev.filter(id => id !== service.id)
                                );
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="mt-2"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Fee Generation - On the Spot */}
              <div className="pt-4 mt-6 border-t">
                <div className="flex items-start space-x-3 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-200 dark:border-gray-700">
                  <Checkbox
                    id="generate_challan"
                    checked={generateFirstChallan}
                    onCheckedChange={(checked) => setGenerateFirstChallan(checked as boolean)}
                    className="mt-1"
                  />
                  <div className="space-y-1 flex-1">
                    <Label htmlFor="generate_challan" className="text-base font-medium flex items-center gap-2 cursor-pointer">
                      {tAdd("generate_challan_title")}
                      <Badge variant="outline" className="text-xs font-normal">{tCommon("optional")}</Badge>
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      {tAdd("generate_challan_desc")}
                    </p>

                    {generateFirstChallan && (
                      <div className="mt-4 animate-in fade-in slide-in-from-top-2">
                        <Label htmlFor="challan_due_date">{tAdd("challan_due_date")}</Label>
                        <Input
                          id="challan_due_date"
                          type="date"
                          value={challanDueDate}
                          onChange={(e) => setChallanDueDate(e.target.value)}
                          className="max-w-xs mt-1"
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          {tAdd("upcoming_month_msg")}:
                          <span className="font-medium ml-1 rtl:mr-1 rtl:ml-0">
                            {new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toLocaleDateString(locale === 'ar' ? 'ar-u-nu-latn' : 'en-US', { month: 'long', year: 'numeric' })}
                          </span>
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

        </TabsContent>

        {/* Family & Emergency Tab */}
        <TabsContent value="family" className="space-y-4 mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-[#022172] dark:text-white">{tAdd("family_tab")}</CardTitle>
              <CardDescription>{tAdd("family_desc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label>{t("fields.link_parent")}</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setShowNewParentForm(!showNewParentForm);
                      updateFormData("linkedParentId", "");
                    }}
                  >
                    {showNewParentForm ? (
                      <>
                        <Trash2 className="mr-2 h-4 w-4 rtl:ml-2 rtl:mr-0" /> {tAdd("btn_cancel_creation")}
                      </>
                    ) : (
                      <>
                        <Plus className="mr-2 h-4 w-4 rtl:ml-2 rtl:mr-0" /> {tAdd("btn_create_parent")}
                      </>
                    )}
                  </Button>
                </div>

                {showNewParentForm ? (
                  <div className="border rounded-lg p-4 space-y-4 bg-muted/20">
                    <h4 className="font-medium text-sm text-[#022172] dark:text-blue-300">{tAdd("new_parent_details")}</h4>

                    {/* Personal Information */}
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>{t("fields.first_name")} <span className="text-red-500">*</span></Label>
                        <Input
                          value={newParentData.first_name}
                          onChange={(e) => setNewParentData({ ...newParentData, first_name: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>{t("fields.last_name")} <span className="text-red-500">*</span></Label>
                        <Input
                          value={newParentData.last_name}
                          onChange={(e) => setNewParentData({ ...newParentData, last_name: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>{tCommon("email")}</Label>
                        <Input
                          type="email"
                          value={newParentData.email}
                          onChange={(e) => setNewParentData({ ...newParentData, email: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>{tCommon("phone")}</Label>
                        <Input
                          value={newParentData.phone}
                          onChange={(e) => setNewParentData({ ...newParentData, phone: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>{t("fields.password")}</Label>
                        <div className="relative">
                          <Input
                            type={showParentPassword ? "text" : "password"}
                            value={newParentData.password || ''}
                            onChange={(e) => setNewParentData({ ...newParentData, password: e.target.value })}
                            placeholder={tAdd("placeholder_auto_password")}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent rtl:left-0 rtl:right-auto"
                            onClick={() => setShowParentPassword(!showParentPassword)}
                            tabIndex={-1}
                          >
                            {showParentPassword ? <EyeOff className="h-4 w-4 text-muted-foreground" /> : <Eye className="h-4 w-4 text-muted-foreground" />}
                          </Button>
                        </div>
                        <p className="text-[10px] text-muted-foreground">{tAdd("help_auto_password")}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>{tCommon("cnic")} <span className="text-red-500">*</span></Label>
                        <Input
                          value={newParentData.cnic || ''}
                          onChange={(e) => setNewParentData({ ...newParentData, cnic: e.target.value })}
                          placeholder={tAdd("placeholder_cnic")}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>{t("fields.relationship_type")} <span className="text-red-500">*</span></Label>
                        <Select
                          value={newParentData.relationship}
                          onValueChange={(v) => setNewParentData({ ...newParentData, relationship: v })}
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Father">{t("fields.father")}</SelectItem>
                            <SelectItem value="Mother">{t("fields.mother")}</SelectItem>
                            <SelectItem value="Guardian">{t("fields.guardian")}</SelectItem>
                            <SelectItem value="Other">{t("fields.other")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Professional Information */}
                    <Separator className="my-2" />
                    <h5 className="font-medium text-xs text-muted-foreground">{tAdd("professional_info")}</h5>
                    <div className="grid grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label>{t("fields.occupation")}</Label>
                        <Input
                          value={newParentData.occupation || ''}
                          onChange={(e) => setNewParentData({ ...newParentData, occupation: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>{t("fields.workplace")}</Label>
                        <Input
                          value={newParentData.workplace || ''}
                          onChange={(e) => setNewParentData({ ...newParentData, workplace: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>{t("fields.income")}</Label>
                        <Input
                          value={newParentData.income || ''}
                          onChange={(e) => setNewParentData({ ...newParentData, income: e.target.value })}
                          placeholder="e.g., 50000-100000"
                        />
                      </div>
                    </div>

                    {/* Address Information - Mandatory */}
                    <Separator className="my-2" />
                    <h5 className="font-medium text-xs text-muted-foreground">{tCommon("address")} <span className="text-red-500">*</span></h5>
                    <div className="space-y-2">
                      <Label>{tCommon("street_address")} <span className="text-red-500">*</span></Label>
                      <Input
                        value={newParentData.address || ''}
                        onChange={(e) => setNewParentData({ ...newParentData, address: e.target.value })}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>{tCommon("city")} <span className="text-red-500">*</span></Label>
                        <Input
                          value={newParentData.city || ''}
                          onChange={(e) => setNewParentData({ ...newParentData, city: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>{tCommon("state")}</Label>
                        <Input
                          value={newParentData.state || ''}
                          onChange={(e) => setNewParentData({ ...newParentData, state: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>{tCommon("zip_code")}</Label>
                        <Input
                          value={newParentData.zip_code || ''}
                          onChange={(e) => setNewParentData({ ...newParentData, zip_code: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>{tCommon("country")}</Label>
                        <Input
                          value={newParentData.country || ''}
                          onChange={(e) => setNewParentData({ ...newParentData, country: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label>{tAdd("parent_search_title")}</Label>
                    <Combobox
                      options={parentOptions}
                      value={formData.linkedParentId}
                      onValueChange={(value) => updateFormData("linkedParentId", value)}
                      onSearchChange={setParentSearchQuery}
                      placeholder={tAdd("parent_search_placeholder")}
                      emptyMessage={isLoadingParents ? tCommon("loading") : parentSearchQuery.length < 2 ? tAdd("search_type_min") : tAdd("no_parents_found")}
                    />
                    {formData.linkedParentId && (
                      <div className="flex items-center gap-2 mt-2">
                        <div className="text-sm text-muted-foreground flex items-center">
                          <span className="bg-green-100 dark:bg-green-950/50 text-green-700 dark:text-green-400 px-2 py-0.5 rounded text-xs mr-2 rtl:ml-2 rtl:mr-0">{tCommon("selected")}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-red-500 hover:text-red-700 hover:bg-red-50"
                            onClick={() => updateFormData("linkedParentId", "")}
                          >
                            <Trash2 className="h-3 w-3 mr-1 rtl:ml-1 rtl:mr-0" /> {tCommon("clear")}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!showNewParentForm && formData.linkedParentId && (
                  <div className="space-y-2">
                    <Label>{t("fields.relationship_type")} <span className="text-red-500">*</span></Label>
                    <Select
                      value={formData.parentRelationType}
                      onValueChange={(value) => updateFormData("parentRelationType", value as any)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={tCommon("select_item", { item: t("fields.relationship_type").toLowerCase() })} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="father">{t("fields.father")}</SelectItem>
                        <SelectItem value="mother">{t("fields.mother")}</SelectItem>
                        <SelectItem value="guardian">{t("fields.guardian")}</SelectItem>
                        <SelectItem value="other">{t("fields.other")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              <Separator className="my-4" />

              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="font-semibold text-[#022172] dark:text-white">{t("fields.emergency_contacts")}</h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addEmergencyContact}
                    className="border-[#57A3CC] text-[#022172]"
                  >
                    <Plus className="mr-2 h-4 w-4 rtl:ml-2 rtl:mr-0" />
                    {tAdd("btn_add_contact")}
                  </Button>
                </div>

                {formData.emergencyContacts.map((contact, index) => (
                  <Card key={index} className="border-[#57A3CC]/30">
                    <CardContent className="pt-4 space-y-3">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-sm font-medium text-[#022172] dark:text-blue-300">
                          {tAdd("contact_n", { n: index + 1 })}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeEmergencyContact(index)}
                          className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <Label>{tCommon("name")}</Label>
                          <Input
                            value={contact.name}
                            onChange={(e) =>
                              updateEmergencyContact(index, "name", e.target.value)
                            }
                            placeholder={tAdd("placeholder_full_name")}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>{t("fields.relationship_type")}</Label>
                          <Input
                            value={contact.relationship}
                            onChange={(e) =>
                              updateEmergencyContact(index, "relationship", e.target.value)
                            }
                            placeholder={tAdd("placeholder_relationship_example")}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>{tCommon("phone")}</Label>
                          <Input
                            value={contact.phone}
                            onChange={(e) =>
                              updateEmergencyContact(index, "phone", e.target.value)
                            }
                            placeholder={tAdd("placeholder_phone")}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>{tCommon("address")}</Label>
                          <Input
                            value={contact.address}
                            onChange={(e) =>
                              updateEmergencyContact(index, "address", e.target.value)
                            }
                            placeholder={tCommon("address")}
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Custom fields for Family category — interleaved via new rendering path */}
              {customFields.some(f => f.category_id === 'family') && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 mt-2 border-t">
                  {getMergedFields(['family']).filter(f => 'isCustom' in f && f.isCustom).map(renderField)}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* System & Identity Tab */}
        <TabsContent value="system" className="space-y-4 mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-[#022172] dark:text-white">{tAdd("system_tab")}</CardTitle>
              <CardDescription>{tAdd("system_desc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {getMergedFields(['system']).map(renderField)}
              </div>
              <div className="max-w-sm">
                <PermissionsSelect baseRole="student" value={permissionProfileId} onChange={setPermissionProfileId} disabled={isSubmitting} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Custom Fields Tab - Only shown if non-standard categories exist */}
        {hasNonStandardCategories && (
          <TabsContent value="custom" className="space-y-4 mt-4">
            <div className="space-y-4">
              {customFieldTemplates
                .filter(cat => !['personal', 'academic', 'medical', 'family', 'system'].includes(cat.id))
                .map((category) => (
                  <Card key={category.id}>
                    <CardHeader>
                      <CardTitle className="text-[#022172] dark:text-white">{category.name}</CardTitle>
                      <CardDescription>
                        {tAdd("additional_tab_desc", { name: category.name })}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {category.fields.map((field) => (
                        <div key={field.id} className="space-y-2">
                          <Label>
                            {field.label}
                            {field.required && <span className="text-red-500 ml-1">*</span>}
                          </Label>
                          {renderCustomFieldInput(field)}
                          {getFieldError(field.id) && (
                            <p className="text-sm text-red-500">{getFieldError(field.id)}</p>
                          )}
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                ))}
            </div>
          </TabsContent>
        )}
      </Tabs>

      {/* Navigation Buttons */}
      <div className="flex justify-between gap-3 pt-4 border-t dark:border-gray-700">
        <Button
          type="button"
          variant="outline"
          onClick={handlePrevious}
          disabled={isFirstTab}
        >
          {tCommon("previous")}
        </Button>

        <div className="flex gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => onSuccess()}
          >
            {tCommon("cancel")}
          </Button>

          {isLastTab ? (
            <Button
              type="button"
              disabled={isSubmitting}
              onClick={() => { if (!isSubmitting) handleSubmit(); }}
              className="bg-gradient-to-r from-[#57A3CC] to-[#022172] text-white hover:opacity-90"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin rtl:ml-2 rtl:mr-0" />
                  {tCommon("saving")}...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4 rtl:ml-2 rtl:mr-0" />
                  {tCommon("save_student")}
                </>
              )}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={handleNext}
              className="bg-gradient-to-r from-[#57A3CC] to-[#022172] text-white hover:opacity-90"
            >
              {tCommon("next")}
            </Button>
          )}
        </div>
      </div>
    </form >

      {/* Fee Challan Modal - shown immediately after fee generation for printing */}
      {showChallanModal && generatedFeeId && (
        <FeeChallanModal
          isOpen={showChallanModal}
          onClose={() => {
            setShowChallanModal(false);
            setGeneratedFeeId(null);
            toast.success(tAdd("msg_enroll_success"));
            if (!generatedCredentials) {
              onSuccess();
            }
          }}
          feeId={generatedFeeId}
          schoolId={activeSchoolId}
        />
      )}

      {/* Generated Credentials Dialog - shown when the backend auto-generated a
          username/password (e.g. no email was provided) so the admin can hand
          them to the student. */}
      <Dialog
        open={!!generatedCredentials}
        onOpenChange={(open) => {
          if (!open) {
            setGeneratedCredentials(null);
            if (!showChallanModal) {
              onSuccess();
            }
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tAdd("credentials_title", { defaultValue: "Student Login Credentials" })}</DialogTitle>
            <DialogDescription>
              {tAdd("credentials_desc", { defaultValue: "No email was provided, so a username and password were auto-generated. Share these with the student — they won't be shown again." })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="flex items-center justify-between rounded-md border p-3">
              <span className="text-sm text-muted-foreground">{tCommon("username", { defaultValue: "Username" })}</span>
              <span className="font-mono font-semibold">{generatedCredentials?.username}</span>
            </div>
            {generatedCredentials?.password && (
              <div className="flex items-center justify-between rounded-md border p-3">
                <span className="text-sm text-muted-foreground">{tCommon("password", { defaultValue: "Password" })}</span>
                <span className="font-mono font-semibold">{generatedCredentials.password}</span>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              onClick={() => {
                setGeneratedCredentials(null);
                if (!showChallanModal) {
                  onSuccess();
                }
              }}
            >
              {tCommon("done", { defaultValue: "Done" })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

