export type DeliveryDestination = {
  city: string;
  label: string;
  locality?: string;
  addressId?: string;
};

type Division = { code: number; name: string };
type District = Division & { wards: Division[] };
type Province = Division & { districts?: District[]; wards?: Division[] };
type AddressData = { legacy: Province[]; current: Province[] };

let addressRequest: Promise<AddressData> | undefined;

export function loadAddressData() {
  addressRequest ||= fetch('/address/vietnam.json')
    .then((response) => {
      if (!response.ok) throw new Error('Không thể tải danh sách địa chỉ.');
      return response.json() as Promise<AddressData>;
    })
    .catch((error) => {
      addressRequest = undefined;
      throw error;
    });
  return addressRequest;
}

const destinationKey = (userId?: string) => 'hon-viet-delivery-' + (userId || 'guest');

export function readDestination(userId?: string): DeliveryDestination | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(destinationKey(userId)) || 'null');
    return typeof stored?.city === 'string' && typeof stored.label === 'string' ? stored : null;
  } catch {
    return null;
  }
}

export function saveDestination(value: DeliveryDestination, userId?: string) {
  try {
    sessionStorage.setItem(destinationKey(userId), JSON.stringify(value));
  } catch {
    // The selected destination remains available on the current page.
  }
}
