import * as React from "react";

interface PorterPickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  porters: { id: string; full_name: string; phone_number?: string }[];
  extras?: { value: string; label: string }[];
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
}
declare const PorterPicker: React.FC<PorterPickerProps>;
export default PorterPicker;
