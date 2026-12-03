"use client";

import { useState, useEffect, useMemo } from "react";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TagsInput } from "@/components/ui/tags-input";
import { MultiSelect } from "@/components/ui/multi-select";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Plus, Trash2, Loader2, CalendarIcon } from "lucide-react";
import { StudentPhotoUpload } from "@/components/ui/student-photo-upload";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import { createParent } from "@/lib/api/parents";
import { useCampus } from "@/context/CampusContext";
import { useAuth } from "@/context/AuthContext";
import { CustomFieldsRenderer } from "@/components/admin/CustomFieldsRenderer";
import { getFieldDefinitions, CustomFieldDefinition } from "@/lib/api/custom-fields";
import { getFieldOrders, getEffectiveFieldOrder, DefaultFieldOrder } from '@/lib/utils/field-ordering';
import { useTranslations } from 'next-intl';
import { PermissionsSelect, applyPermissionProfile } from '@/components/shared/PermissionsSelect';

// Zod validation schema
const parentSchema = z.object({
  relationshipType: z.enum(["mother", "father", "both", "guardian"], {
    message: "Please select a relationship type",
  }),
  guardianRelationship: z.string().optional(),

  // Primary Guardian (Mother/Guardian 1) — presence/required-ness for these is
  // enforced separately in handleSubmit via orderedStandardFields (so admins
  // can toggle "Req" off per field in Settings); only format is validated here.
  primaryFirstName: z.string().min(2, "First name must be at least 2 characters").or(z.literal("")),
  primaryLastName: z.string().min(2, "Last name must be at least 2 characters").or(z.literal("")),
  primaryEmail: z.string().email("Invalid email address").optional().or(z.literal("")),
  primaryPhone: z.string(),
  primaryCNIC: z.string(),
  primaryOccupation: z.string(),

  // Secondary Guardian (Father/Guardian 2) - optional
  secondaryFirstName: z.string().optional(),
  secondaryLastName: z.string().optional(),
  secondaryEmail: z.string().email("Invalid email address").optional().or(z.literal("")),
  secondaryPhone: z.string().optional(),
});

// Standard Field Definitions with Sort Orders
const STANDARD_FIELDS = [
  // PRIMARY INFO (Category: personal / professional)
  { id: 'primaryFirstName', label: 'First Name', type: 'text', category: 'personal', sort_order: 1, required: true, width: 'half' },
  { id: 'primaryLastName', label: 'Last Name', type: 'text', category: 'personal', sort_order: 2, required: true, width: 'half' },
  { id: 'primaryCNIC', label: 'CNIC / ID Number', type: 'text', category: 'personal', sort_order: 3, required: true, width: 'half', placeholder: 'XXXXX-XXXXXXX-X' },
  { id: 'primaryPhone', label: 'Phone Number', type: 'tel', category: 'personal', sort_order: 4, required: true, width: 'half', placeholder: '+92 XXX XXXXXXX' },
  { id: 'primaryEmail', label: 'Email Address', type: 'email', category: 'personal', sort_order: 5, required: false, width: 'half', placeholder: 'email@example.com' },
  { id: 'primaryOccupation', label: 'Occupation', type: 'text', category: 'professional', sort_order: 1, required: true, width: 'half', placeholder: 'e.g., Teacher' },
  { id: 'primaryWorkplace', label: 'Workplace', type: 'text', category: 'professional', sort_order: 2, required: false, width: 'half' },
  { id: 'primaryIncome', label: 'Monthly Income', type: 'number', category: 'professional', sort_order: 3, required: false, width: 'half' },

  // CONTACT INFO (Category: contact / emergency)
  { id: 'address', label: 'Home Address', type: 'textarea', category: 'contact', sort_order: 1, required: false, width: 'full' },
  { id: 'city', label: 'City', type: 'text', category: 'contact', sort_order: 2, required: false, width: 'half' },
  { id: 'state', label: 'State/Province', type: 'text', category: 'contact', sort_order: 3, required: false, width: 'half' },
  { id: 'zipCode', label: 'ZIP/Postal Code', type: 'text', category: 'contact', sort_order: 4, required: false, width: 'half' },
  { id: 'country', label: 'Country', type: 'text', category: 'contact', sort_order: 5, required: false, width: 'half', defaultValue: 'Pakistan' },
  // Emergency
  { id: 'emergencyContactName', label: 'Emergency Contact Name', type: 'text', category: 'emergency', sort_order: 1, required: false, width: 'third' },
  { id: 'emergencyContactRelation', label: 'Relationship', type: 'text', category: 'emergency', sort_order: 2, required: false, width: 'third' },
  { id: 'emergencyContactPhone', label: 'Phone', type: 'tel', category: 'emergency', sort_order: 3, required: false, width: 'third' },

  // SYSTEM (Category: system)
  { id: 'username', label: 'Username', type: 'text', category: 'system', sort_order: 1, required: false, width: 'half', help: 'Auto-generated if empty' },
  { id: 'password', label: 'Password', type: 'text', category: 'system', sort_order: 2, required: false, width: 'half', help: 'Auto-generated' },
  { id: 'notes', label: 'Additional Notes', type: 'textarea', category: 'system', sort_order: 3, required: false, width: 'full' },
];

interface AddParentFormProps {
  onSuccess: () => void;
}

export function AddParentForm({ onSuccess }: AddParentFormProps) {
  const t = useTranslations('parents');
  const { user } = useAuth();
  const campusContext = useCampus();
  const selectedCampus = campusContext?.selectedCampus;
  const { mutate } = useSWRConfig();
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  const [loadingFields, setLoadingFields] = useState(true);
  const [defaultFieldOrders, setDefaultFieldOrders] = useState<DefaultFieldOrder[]>([]);
  const [orderedStandardFields, setOrderedStandardFields] = useState(STANDARD_FIELDS);
  const impersonatedSchoolId = typeof window !== 'undefined' ? sessionStorage.getItem('impersonatedSchoolId') : null;
  const activeSchoolId = campusContext?.selectedCampus?.id || impersonatedSchoolId || user?.school_id || '';
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string>('');
  const [permissionProfileId, setPermissionProfileId] = useState('');
  const [uniqueUserNum] = useState(() => Math.floor(1000 + Math.random() * 9000));
  const [activeTab, setActiveTab] = useState<string>("relationship");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const isLastTab = activeTab === "preferences";

  const [formData, setFormData] = useState<Record<string, any>>({
    relationshipType: "",
    guardianRelationship: "",

    // Standard Fields defaults
    primaryFirstName: "",
    primaryLastName: "",
    primaryCNIC: "",
    primaryEmail: "",
    primaryPhone: "",
    primaryOccupation: "",
    primaryWorkplace: "",
    primaryIncome: "",

    // Secondary defaults
    secondaryFirstName: "",
    secondaryLastName: "",
    secondaryCNIC: "",
    secondaryEmail: "",
    secondaryPhone: "",
    secondaryOccupation: "",
    secondaryWorkplace: "",
    secondaryIncome: "",

    address: "",
    city: "",
    state: "",
    zipCode: "",
    country: "Pakistan",

    emergencyContactName: "",
    emergencyContactRelation: "",
    emergencyContactPhone: "",

    username: "",
    password: Math.floor(10000000 + Math.random() * 90000000).toString(),
    status: "active",
    notes: "",

    // Container for custom field values
    customFieldsValues: {},
  });


  // Fetch Custom Fields
  useEffect(() => {
    const loadFields = async () => {
      try {
        const campusId = selectedCampus?.id;
        const [fieldsResponse, ordersResponse] = await Promise.all([
          getFieldDefinitions('parent', campusId),
          getFieldOrders('parent', undefined, campusId)
        ]);

        // Apply saved default field orders
        if (ordersResponse.success && ordersResponse.data) {
          setDefaultFieldOrders(ordersResponse.data);

          // Apply orders to STANDARD_FIELDS
          const orderedFields = STANDARD_FIELDS.map(field => {
            // Get effective order for this field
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
        }
      } catch (err) {
        console.error("Error loading custom fields", err);
      } finally {
        setLoadingFields(false);
      }
    };
    loadFields();
  }, [selectedCampus?.id]);

  const getFieldError = (fieldName: string): string | undefined => {
    return formErrors[fieldName];
  };

  // Auto-generate username logic
  useEffect(() => {
    if (formData.primaryFirstName && formData.primaryLastName) {
      const cleanFirst = formData.primaryFirstName.toLowerCase().replace(/[^a-z0-9]/g, '');
      const cleanLast = formData.primaryLastName.toLowerCase().replace(/[^a-z0-9]/g, '');
      setFormData(prev => ({ ...prev, username: `${cleanFirst}${cleanLast}${uniqueUserNum}` }));
    }
  }, [formData.primaryFirstName, formData.primaryLastName, uniqueUserNum]);

  const handleStandardChange = (id: string, value: any) => {
    setFormData(prev => ({ ...prev, [id]: value }));
  };

  const handleCustomChange = (key: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      customFieldsValues: {
        ...prev.customFieldsValues,
        [key]: value
      }
    }));
  };

  const handleSubmit = async () => {
    setFormErrors({});

    try {
      // Zod Validation for standard fields
      // We need to construct an object that matches what schema expects
      const validationPayload = {
        ...formData,
      };

      const validatedData = parentSchema.parse(validationPayload);

      // Standard-field required-ness is admin-configurable (Settings → Req
      // toggle), so it's enforced here against orderedStandardFields rather
      // than baked into the Zod schema above.
      const requiredErrors: Record<string, string> = {};
      const primaryFieldIds: (keyof typeof formData)[] = [
        'primaryFirstName', 'primaryLastName', 'primaryEmail', 'primaryPhone', 'primaryCNIC', 'primaryOccupation',
      ];
      primaryFieldIds.forEach((fieldId) => {
        const isRequired = orderedStandardFields.find(f => f.id === fieldId)?.required ?? true;
        if (isRequired && !formData[fieldId]) {
          requiredErrors[fieldId] = t('validation.fieldRequired', { field: STANDARD_FIELDS.find(f => f.id === fieldId)?.label ?? fieldId });
        }
      });

      // Validate required custom fields
      const customErrors: Record<string, string> = {};
      customFields.forEach(field => {
        if (field.required) {
          const val = formData.customFieldsValues[field.field_key];
          if (!val || (Array.isArray(val) && val.length === 0)) {
            customErrors[`custom_${field.field_key}`] = `${field.label} is required`;
          }
        }
      });

      if (Object.keys(requiredErrors).length > 0 || Object.keys(customErrors).length > 0) {
        setFormErrors({ ...requiredErrors, ...customErrors });
        toast.error(t('validation.fillRequiredCustomFields'));
        return;
      }

      setIsSubmitting(true);

      const response = await createParent({
        school_id: activeSchoolId || undefined,
        campus_id: activeSchoolId || undefined,
        profile_photo_url: profilePhotoUrl || undefined,
        first_name: validatedData.primaryFirstName,
        last_name: validatedData.primaryLastName,
        email: validatedData.primaryEmail || undefined,
        phone: validatedData.primaryPhone,
        password: formData.password || undefined, // FIX: Send the frontend-generated password to backend
        occupation: validatedData.primaryOccupation || undefined,
        workplace: formData.primaryWorkplace || undefined,
        income: formData.primaryIncome || undefined,
        cnic: validatedData.primaryCNIC || undefined,
        address: formData.address || undefined,
        city: formData.city || undefined,
        state: formData.state || undefined,
        zip_code: formData.zipCode || undefined,
        country: formData.country || undefined,
        emergency_contact_name: formData.emergencyContactName || undefined,
        emergency_contact_relation: formData.emergencyContactRelation || undefined,
        emergency_contact_phone: formData.emergencyContactPhone || undefined,
        notes: formData.notes || undefined,
        custom_fields: formData.customFieldsValues,
        metadata: {
          secondary_parent: formData.relationshipType === 'both' || formData.relationshipType === 'guardian' ? {
            first_name: formData.secondaryFirstName,
            last_name: formData.secondaryLastName,
            cnic: formData.secondaryCNIC,
            email: formData.secondaryEmail,
            phone: formData.secondaryPhone,
            occupation: formData.secondaryOccupation,
            workplace: formData.secondaryWorkplace,
            income: formData.secondaryIncome,
          } : null,
          relationship_type: formData.relationshipType,
          guardian_relationship: formData.guardianRelationship,
        }
      });

      if (response.success) {
        toast.success(t('toasts.parentAdded'));
        const permError = await applyPermissionProfile('parent', permissionProfileId, response.data?.id);
        if (permError) toast.warning(`Parent created, but permissions were not applied: ${permError}. You can set them on the parent's page.`, { duration: 12000 });
        // Invalidate all parents cache to refresh the list
        await mutate((key) => Array.isArray(key) && key[0] === 'parents', undefined, { revalidate: true });
        onSuccess();
      } else {
        toast.error(response.error || t('toasts.failedAddParent'));
      }
    } catch (error) {
      setIsSubmitting(false);
      if (error instanceof z.ZodError) {
        const errors: Record<string, string> = {};
        error.issues.forEach((err: z.ZodIssue) => {
          if (err.path) {
            errors[err.path[0].toString()] = err.message;
          }
        });
        setFormErrors(errors);
        toast.error(t('validation.fixFormErrors'));

        // Simple tab switching logic based on errors
        const hasPrimaryError = Object.keys(errors).some(k => k.startsWith('primary'));
        const hasContactError = Object.keys(errors).some(k => ['address', 'city'].includes(k));

        if (errors.relationshipType) setActiveTab("relationship");
        else if (hasPrimaryError) setActiveTab("primary");
        else if (hasContactError) setActiveTab("contact");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const getPrimaryLabel = () => {
    switch (formData.relationshipType) {
      case "mother": return t('relationshipLabels.motherPossessive');
      case "father": return t('relationshipLabels.fatherPossessive');
      case "both": return t('relationshipLabels.motherPossessive');
      case "guardian": return formData.guardianRelationship
        ? t('relationshipLabels.guardianPossessiveCustom', { relation: formData.guardianRelationship })
        : t('relationshipLabels.guardianPossessive');
      default: return t('relationshipLabels.primaryGuardianPossessive');
    }
  };

  const getSecondaryLabel = () => {
    switch (formData.relationshipType) {
      case "both": return t('relationshipLabels.fatherPossessive');
      default: return t('relationshipLabels.secondaryGuardianPossessive');
    }
  };

  const showSecondarySection = formData.relationshipType === "both" || formData.relationshipType === "guardian";

  // Merge & Sort Fields Logic
  const getMergedFields = (categories: string[]) => {
    // 1. Filter standard fields (using ordered fields)
    const relevantStandard = orderedStandardFields.filter(f => categories.includes(f.category));

    // 2. Filter custom fields
    const relevantCustom = customFields.filter(f => {
      return categories.includes(f.category_id);
    }).map(f => {
      const finalSortOrder = f.sort_order !== undefined && f.sort_order !== null ? f.sort_order : 1000;
      console.log(`Parent Custom field "${f.label}" - Original sort_order: ${f.sort_order}, Final: ${finalSortOrder}`);
      return {
        ...f,
        isCustom: true,
        id: f.field_key,
        sort_order: finalSortOrder
      };
    });

    // 3. Merge
    const merged = [...relevantStandard, ...relevantCustom];

    console.log('Parent merged before sort:', merged.map(f => ({ label: f.label, sort_order: f.sort_order, isCustom: 'isCustom' in f && !!f.isCustom })));

    // 4. Sort
    const sorted = merged.sort((a, b) => {
      const aOrder = a.sort_order !== undefined && a.sort_order !== null ? a.sort_order : 1000;
      const bOrder = b.sort_order !== undefined && b.sort_order !== null ? b.sort_order : 1000;
      return aOrder - bOrder;
    });

    console.log('Parent merged after sort:', sorted.map(f => ({ label: f.label, sort_order: f.sort_order, isCustom: 'isCustom' in f && !!f.isCustom })));

    return sorted;
  };

  const renderField = (field: any) => {
    const isCustom = !!field.isCustom;
    // Initialize multi-select fields as arrays
    const defaultValue = field.type === 'multi-select' ? [] : '';
    const value = isCustom ? (formData.customFieldsValues[field.field_key] ?? defaultValue) : (formData[field.id] ?? defaultValue);
    const handleChange = (val: any) => isCustom ? handleCustomChange(field.field_key, val) : handleStandardChange(field.id, val);
    const error = isCustom ? formErrors[`custom_${field.field_key}`] : getFieldError(field.id);

    const widthClass = field.width === 'full' ? 'col-span-1 md:col-span-2' :
      field.width === 'third' ? 'col-span-1 md:col-span-1 lg:col-span-1' : // Approx 1/3 if grid is 3
        'col-span-1';

    // Wrapper Style
    const wrapperClass = `${widthClass} space-y-2`;

    // Helper for select options
    const renderSelect = () => (
      <Select value={value} onValueChange={handleChange}>
        <SelectTrigger className={error ? "border-red-500" : ""}>
          <SelectValue placeholder={`Select ${field.label}`} />
        </SelectTrigger>
        <SelectContent>
          {field.options && field.options.length > 0 ? (
            field.options.map((opt: string) => (
              <SelectItem key={opt} value={opt}>{opt}</SelectItem>
            ))
          ) : (
            <SelectItem value="no-options" disabled>
              No options available
            </SelectItem>
          )}
        </SelectContent>
      </Select>
    );

    return (
      <div key={field.id} className={wrapperClass}>
        <Label htmlFor={field.id}>
          {field.label} {field.required && <span className="text-red-500">*</span>}
        </Label>

        {field.type === 'text' || field.type === 'email' || field.type === 'number' || field.type === 'tel' ? (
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
            placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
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
          renderSelect()
        ) : field.type === 'date' ? (
          <Input
            type="date"
            value={value}
            onChange={(e) => handleChange(e.target.value)}
            className={error ? "border-red-500" : ""}
          />
        ) : field.type === 'checkbox' ? (
          <div className="flex items-center space-x-2 pt-2">
            <Checkbox checked={!!value} onCheckedChange={handleChange} id={field.id} />
            <label htmlFor={field.id} className="text-sm cursor-pointer">{field.label}</label>
          </div>
        ) : field.type === 'file' ? (
          <div className="space-y-2">
            <Input
              type="file"
              id={field.id}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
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
            placeholder={`Select ${field.label.toLowerCase()}`}
          />
        ) : null}

        {field.id === 'primaryEmail' && !field.required && !value && (
          <p className="text-xs text-muted-foreground">
            Leave blank — parent will log in with an auto-generated username.
          </p>
        )}
        {field.help && <p className="text-xs text-muted-foreground">{field.help}</p>}
        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    );
  };

  // Handle Enter key to prevent auto-submission
  const handleKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'Enter') {
      const target = e.target as HTMLElement;
      // Allow Enter in textareas
      if (target.tagName === 'TEXTAREA') {
        return;
      }
      // Always prevent default Enter behavior to stop form auto-submission
      e.preventDefault();
    }
  };

  // Show loading state while custom fields load to prevent flicker
  if (loadingFields) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#022172]"></div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      onKeyDown={handleKeyDown}
      className="space-y-6"
    >
      <Tabs value={activeTab} className="w-full">
        {/* Progress Indicator */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium">
              {t('stepOf', { step: activeTab === "relationship" ? 1 : activeTab === "primary" ? 2 : activeTab === "contact" ? 3 : 4, total: 4 })}
            </span>
            <span className="text-sm text-muted-foreground">
              {activeTab === "relationship" && t('steps.relationshipType')}
              {activeTab === "primary" && t('steps.guardianInformation')}
              {activeTab === "contact" && t('steps.contactAddress')}
              {activeTab === "preferences" && t('steps.preferences')}
            </span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div
              className="bg-gradient-to-r from-[#57A3CC] to-[#022172] h-2 rounded-full transition-all duration-300"
              style={{
                width: activeTab === "relationship" ? "25%" : activeTab === "primary" ? "50%" : activeTab === "contact" ? "75%" : "100%"
              }}
            />
          </div>
        </div>

        {/* 1. Relationship Type */}
        <TabsContent value="relationship" className="space-y-6 mt-6">
          <Card>
            <CardContent className="pt-6 space-y-6">
              <div className="space-y-4">
                <Label className="text-base font-semibold">
                  {t('relationshipTypeLabel')} <span className="text-red-500">*</span>
                </Label>
                <RadioGroup
                  value={formData.relationshipType}
                  onValueChange={(value) => setFormData(prev => ({ ...prev, relationshipType: value }))}
                  className={getFieldError("relationshipType") ? "border border-red-500 rounded-lg p-4" : ""}
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Radio options ... simplified for brevity but kept functional */}
                    {[{ id: 'mother', label: t('relationshipTypes.motherOnly'), sub: t('relationshipTypes.motherOnlySub') },
                    { id: 'father', label: t('relationshipTypes.fatherOnly'), sub: t('relationshipTypes.fatherOnlySub') },
                    { id: 'both', label: t('relationshipTypes.bothParents'), sub: t('relationshipTypes.bothParentsSub') },
                    { id: 'guardian', label: t('relationshipTypes.guardianOther'), sub: t('relationshipTypes.guardianOtherSub') }].map((opt) => (
                      <div key={opt.id} className="flex items-center space-x-3 border rounded-lg p-4 hover:bg-muted/50 cursor-pointer">
                        <RadioGroupItem value={opt.id} id={opt.id} />
                        <Label htmlFor={opt.id} className="flex-1 cursor-pointer">
                          <div className="font-semibold">{opt.label}</div>
                          <div className="text-xs text-muted-foreground">{opt.sub}</div>
                        </Label>
                      </div>
                    ))}
                  </div>
                </RadioGroup>
                {getFieldError("relationshipType") && <p className="text-sm text-red-500">{getFieldError("relationshipType")}</p>}
              </div>

              {/* Guardian Relationship Input */}
              {formData.relationshipType === 'guardian' && (
                <div className="space-y-2">
                  <Label htmlFor="guardianRelationship">{t('specifyRelationship')}</Label>
                  <Input
                    id="guardianRelationship"
                    value={formData.guardianRelationship}
                    onChange={(e) => setFormData(prev => ({ ...prev, guardianRelationship: e.target.value }))}
                    placeholder="e.g. Uncle"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. Primary Guardian & Info (Mixed with Personal/Professional fields) */}
        <TabsContent value="primary" className="space-y-6 mt-6">
          <Card>
            <CardContent className="pt-6 space-y-6">
              <h3 className="text-lg font-semibold">{getPrimaryLabel()} Information</h3>

              {/* Photo Upload */}
              <div className="space-y-1.5">
                <Label>Profile Photo</Label>
                <StudentPhotoUpload
                  value={profilePhotoUrl}
                  onChange={setProfilePhotoUrl}
                  schoolId={activeSchoolId}
                  role="parent"
                  label="Upload Photo"
                  className="max-w-xs"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Render Primary fields (Personal + Professional) sorted */}
                {getMergedFields(['personal', 'professional']).map(renderField)}
              </div>

              {/* Secondary Guardian Section (Hardcoded for now as it doesn't map cleanly to global custom fields yet, or usage is complex) */}
              {showSecondarySection && (
                <>
                  <hr className="my-6 col-span-2" />
                  <h3 className="text-lg font-semibold">{getSecondaryLabel()} Information</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Manually render Secondary fields for now as they are not in the main 'custom field' flow typically */}
                    <div className="space-y-2">
                      <Label>{t('fields.firstName')}</Label>
                      <Input value={formData.secondaryFirstName} onChange={(e) => handleStandardChange('secondaryFirstName', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label>{t('fields.lastName')}</Label>
                      <Input value={formData.secondaryLastName} onChange={(e) => handleStandardChange('secondaryLastName', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label>{t('fields.cnic')}</Label>
                      <Input value={formData.secondaryCNIC} onChange={(e) => handleStandardChange('secondaryCNIC', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label>{t('fields.phone')}</Label>
                      <Input value={formData.secondaryPhone} onChange={(e) => handleStandardChange('secondaryPhone', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label>{t('fields.email')}</Label>
                      <Input value={formData.secondaryEmail} onChange={(e) => handleStandardChange('secondaryEmail', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label>{t('occupation')}</Label>
                      <Input value={formData.secondaryOccupation} onChange={(e) => handleStandardChange('secondaryOccupation', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label>{t('workplace')}</Label>
                      <Input value={formData.secondaryWorkplace} onChange={(e) => handleStandardChange('secondaryWorkplace', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label>{t('monthlyIncome')}</Label>
                      <Input value={formData.secondaryIncome} onChange={(e) => handleStandardChange('secondaryIncome', e.target.value)} />
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 3. Contact Info */}
        <TabsContent value="contact" className="space-y-6 mt-6">
          <Card>
            <CardContent className="pt-6 space-y-6">
              <h3 className="text-lg font-semibold">{t('contactInfo')}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {getMergedFields(['contact']).map(renderField)}
              </div>

              <hr className="my-6" />
              <h3 className="text-lg font-semibold">{t('emergencyContact')}</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {getMergedFields(['emergency']).map(renderField)}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. Preferences / System */}
        <TabsContent value="preferences" className="space-y-6 mt-6">
          <Card>
            <CardContent className="pt-6 space-y-6">
              <h3 className="text-lg font-semibold">{t('systemAccess')}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {getMergedFields(['system']).map(renderField)}
              </div>
              <div className="max-w-sm">
                <PermissionsSelect baseRole="parent" value={permissionProfileId} onChange={setPermissionProfileId} disabled={isSubmitting} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

      </Tabs>

      {/* Navigation Buttons */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between pt-4">
        <Button type="button" variant="outline"
          onClick={() => {
            if (activeTab === 'primary') setActiveTab('relationship');
            else if (activeTab === 'contact') setActiveTab('primary');
            else if (activeTab === 'preferences') setActiveTab('contact');
          }}
          disabled={activeTab === 'relationship'}
        >
          {t('back')}
        </Button>

        {activeTab !== 'preferences' ? (
          <Button type="button" onClick={() => {
            if (activeTab === 'relationship' && !formData.relationshipType) {
              toast.error(t('validation.selectRelationshipType'));
              return;
            }
            if (activeTab === 'relationship') setActiveTab('primary');
            else if (activeTab === 'primary') setActiveTab('contact');
            else if (activeTab === 'contact') setActiveTab('preferences');
          }} className="bg-gradient-to-r from-[#57A3CC] to-[#022172] text-white">
            {t('next')}
          </Button>
        ) : (
          <Button
            type="button"
            disabled={isSubmitting}
            onClick={() => { if (!isSubmitting) handleSubmit(); }}
            className="bg-gradient-to-r from-[#57A3CC] to-[#022172] text-white"
          >
            {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t('saving')}</> : t('addParent')}
          </Button>
        )}
      </div>
    </form>
  );
}
