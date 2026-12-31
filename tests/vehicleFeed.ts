import { PbfWriter } from 'pbf';

export interface TestVehicle {
  id: string;
  route: string;
  latitude: number;
  longitude: number;
  metresPerSecond?: number;
  seconds?: number;
}

function writeVehicle(vehicle: TestVehicle, writer: PbfWriter): void {
  writer.writeMessage(1, (route: string, trip: PbfWriter) => trip.writeStringField(5, route), vehicle.route);
  writer.writeMessage(2, writePosition, vehicle);
  writer.writeVarintField(4, 1);
  if (vehicle.seconds !== undefined) writer.writeVarintField(5, vehicle.seconds);
  writer.writeMessage(8, (id: string, descriptor: PbfWriter) => descriptor.writeStringField(1, id), vehicle.id);
}

function writePosition({ latitude, longitude, metresPerSecond }: TestVehicle, writer: PbfWriter): void {
  writer.writeFloatField(1, latitude);
  writer.writeFloatField(2, longitude);
  if (metresPerSecond !== undefined) writer.writeFloatField(5, metresPerSecond);
}

function writeEntity(vehicle: TestVehicle, writer: PbfWriter): void {
  writer.writeStringField(1, vehicle.id);
  writer.writeMessage(4, writeVehicle, vehicle);
}

function writeHeader(seconds: number, writer: PbfWriter): void {
  writer.writeStringField(1, '2.0');
  writer.writeVarintField(2, 0);
  writer.writeVarintField(3, seconds);
}

export function vehicleFeed(seconds: number, vehicles: TestVehicle[]): Uint8Array<ArrayBuffer> {
  const writer = new PbfWriter();
  writer.writeMessage(1, writeHeader, seconds);
  for (const vehicle of vehicles) writer.writeMessage(2, writeEntity, vehicle);
  return new Uint8Array(writer.finish());
}
