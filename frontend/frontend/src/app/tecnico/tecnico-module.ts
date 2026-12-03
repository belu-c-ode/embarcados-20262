import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular/lazy';
import { FormsModule } from '@angular/forms';
import { TecnicoPage } from './tecnico.page';

import { TecnicoPageRoutingModule } from './tecnico-routing-module';


@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    TecnicoPageRoutingModule
  ],
  declarations: [TecnicoPage]
})
export class TecnicoPageModule {}
