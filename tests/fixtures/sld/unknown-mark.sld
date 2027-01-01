<StyledLayerDescriptor version="1.0.0" xmlns:ogc="http://www.opengis.net/ogc">
  <NamedLayer>
    <Name>places</Name>
    <UserStyle>
      <Name>mixed</Name>
      <Rule>
        <Name>big-towns</Name>
        <MinScaleDenominator>1000</MinScaleDenominator>
        <MaxScaleDenominator>500000</MaxScaleDenominator>
        <ogc:Filter>
          <ogc:And>
            <ogc:PropertyIsEqualTo>
              <ogc:PropertyName>kind</ogc:PropertyName>
              <ogc:Literal>town</ogc:Literal>
            </ogc:PropertyIsEqualTo>
            <ogc:PropertyIsGreaterThan>
              <ogc:PropertyName>pop</ogc:PropertyName>
              <ogc:Literal>1000</ogc:Literal>
            </ogc:PropertyIsGreaterThan>
          </ogc:And>
        </ogc:Filter>
        <PointSymbolizer>
          <Graphic>
            <Mark>
              <WellKnownName>hexagon</WellKnownName>
              <Fill><CssParameter name="fill">#333333</CssParameter></Fill>
              <Stroke>
                <CssParameter name="stroke">#FFFFFF</CssParameter>
                <CssParameter name="stroke-width">2</CssParameter>
              </Stroke>
            </Mark>
            <Size>14</Size>
          </Graphic>
        </PointSymbolizer>
        <TextSymbolizer>
          <Label><ogc:PropertyName>name</ogc:PropertyName></Label>
        </TextSymbolizer>
      </Rule>
      <Rule>
        <Name>rest</Name>
        <ElseFilter/>
        <PointSymbolizer>
          <Graphic>
            <Mark>
              <Fill><CssParameter name="fill">#BBBBBB</CssParameter></Fill>
            </Mark>
          </Graphic>
        </PointSymbolizer>
      </Rule>
    </UserStyle>
  </NamedLayer>
</StyledLayerDescriptor>
